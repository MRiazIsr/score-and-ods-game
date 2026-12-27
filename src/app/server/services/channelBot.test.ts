import { beforeEach, expect, test } from "bun:test";
import type { BotApi } from "../telegram/botApi";
import { handleUpdate } from "./channelBot";

const NOW = new Date("2026-12-24T12:00:00Z");
const BOT = 123456;
const PERSON = 42;
const CHANNEL = -1001234567890;
const CODE = "abcdefghij";

const DEFAULT = "Я провожу конкурсы прогнозов в каналах. Лигу для канала создают на сайте.";
const OLD = "Ссылка устарела. Открой лигу на сайте, вкладку «Telegram», и нажми «Подключить канал» ещё раз.";

let calls: unknown[][];
let replies: { chatId: number; text: string; keyboard?: unknown }[];
let may: Record<number, "yes" | "no" | "unknown">;
let claimed: { name: string } | null;
let bound: { ok: true; name: string } | { ok: false; reason: "noCode" | "taken" };

beforeEach(() => {
    [calls, replies, claimed] = [[], [], { name: "Ice <b>" }];
    may = { [PERSON]: "yes", [BOT]: "yes" };
    bound = { ok: true, name: "Ice <b>" };
});

const bot: BotApi = {
    botId: BOT,
    sendPost: async () => ({ kind: "unknown" }),
    reply: async (chatId, text, keyboard) => { replies.push({ chatId, text, keyboard }); },
    canPost: async (chatId, userId) => { calls.push(["canPost", chatId, userId]); return may[userId]; },
};
const leagues: NonNullable<Parameters<typeof handleUpdate>[3]> = {
    claimConnectCode: async (...args) => { calls.push(["claim", ...args]); return claimed; },
    bindChannel: async (...args) => { calls.push(["bind", ...args]); return bound; },
    disconnect: async (...args) => { calls.push(["disconnect", ...args]); },
};
const handle = (update: unknown) => handleUpdate(update, bot, "my_bot", leagues, NOW);

const from = { id: PERSON, is_bot: false, first_name: "Ivan" };
const message = (fields: object) => ({ update_id: 1, message: { message_id: 1, from, chat: { id: PERSON, type: "private" }, ...fields } });
const MAY_POST = { status: "administrator", can_post_messages: true };
const member = (status: string, extra: object = {}, type = "channel", id = BOT, old: object = { status: "left" }) => ({
    update_id: 1,
    my_chat_member: {
        chat: { id: CHANNEL, type, title: "Hockey", username: "hockey" }, from,
        old_chat_member: { user: { id, is_bot: true }, ...old },
        new_chat_member: { user: { id, is_bot: true }, status, ...extra },
    },
});
/** The admin has given the bot the right to post. `old`: what it was before. */
const added = (old?: object) => member("administrator", { can_post_messages: true }, "channel", BOT, old);

test("a claimed code is answered with a button in the message that adds the bot to a channel", async () => {
    await handle(message({ text: `/start ${CODE}` }));
    expect(calls).toEqual([["claim", CODE, "42", NOW]]);
    expect(replies).toEqual([{
        chatId: PERSON,
        text: "Выбери канал для лиги «Ice <b>». Я попрошу только право публиковать сообщения. Если я уже администратор этого канала, сначала убери меня оттуда.",
        keyboard: { inline_keyboard: [[{ text: "Выбрать канал", url: "https://t.me/my_bot?startchannel&admin=post_messages" }]] },
    }]);
});

test("/start may name the bot", async () => {
    await handle(message({ text: `/start@my_bot ${CODE}` }));
    expect(calls).toEqual([["claim", CODE, "42", NOW]]);
});

test("a code that is not claimed is old", async () => {
    claimed = null;
    await handle(message({ text: `/start ${CODE}` }));
    expect(replies).toEqual([{ chatId: PERSON, text: OLD, keyboard: undefined }]);
});

test("a code of another shape is not looked up", async () => {
    for (const code of ["abc", "ABCDEFGHIJ", `${CODE}k`]) await handle(message({ text: `/start ${code}` }));
    expect(calls).toEqual([]);
    expect(replies.map((r) => r.text)).toEqual([OLD, OLD, OLD]);
});

test("anything else in private gets the description", async () => {
    for (const fields of [{ text: "/start" }, { text: "hi" }, { sticker: {} }]) await handle(message(fields));
    expect(calls).toEqual([]);
    expect(replies.map((r) => r.text)).toEqual([DEFAULT, DEFAULT, DEFAULT]);
});

test("a channel is bound when its admin gives the bot the right to post", async () => {
    await handle(added());
    expect(calls).toEqual([["bind", "42", { id: CHANNEL, title: "Hockey", username: "hockey" }, NOW]]);
    expect(replies).toEqual([{
        chatId: PERSON,
        text: "Готово! Лига «Ice <b>» подключена к каналу «Hockey». Остальное настраивается на сайте.",
        keyboard: { remove_keyboard: true },
    }]);
});

test("a private channel has no username", async () => {
    const update = added();
    await handle({ ...update, my_chat_member: { ...update.my_chat_member, chat: { id: CHANNEL, type: "channel", title: "Hockey" } } });
    expect(calls).toEqual([["bind", "42", { id: CHANNEL, title: "Hockey", username: null }, NOW]]);
});

test("a taken channel and an old code say why", async () => {
    bound = { ok: false, reason: "taken" };
    await handle(added());
    bound = { ok: false, reason: "noCode" };
    await handle(added());
    expect(replies.map((r) => [r.text, r.keyboard])).toEqual([
        ["В этом канале уже идёт другая лига. Выбери другой канал или сначала убери меня из администраторов этого канала.", undefined],
        [OLD, undefined],
    ]);
});

test("another right of a bot that could post already is no reason to write", async () => {
    bound = { ok: false, reason: "noCode" };
    await handle(added(MAY_POST));
    expect(replies).toEqual([]);
});

test("a bot that lost the right to post is disconnected", async () => {
    may[BOT] = "no";
    for (const update of [member("left"), member("kicked"), member("member"), member("administrator", { can_post_messages: false })]) {
        await handle(update);
    }
    expect(calls.filter(([name]) => name === "disconnect")).toEqual(Array(4).fill(["disconnect", CHANNEL]));
});

test("an old or unconfirmed removal does not disconnect", async () => {
    for (const answer of ["yes", "unknown"] as const) {
        may[BOT] = answer;
        await handle(member("left"));
    }
    expect(calls).toEqual(Array(2).fill(["canPost", CHANNEL, BOT]));
});

test("everything else does nothing", async () => {
    const edited = { update_id: 1, edited_message: message({ text: "hi" }).message };
    const post = { update_id: 1, channel_post: message({ text: "hi" }).message };
    for (const update of [
        {}, null, undefined, "x", 1, [], { update_id: 1 }, edited, post,
        message({ text: `/start ${CODE}`, chat: { id: -5, type: "group" } }),
        message({ text: `/start ${CODE}`, from: { ...from, is_bot: true } }),
        member("administrator", { can_post_messages: true }, "supergroup"),
        member("administrator", { can_post_messages: true }, "channel", 777),
        member("left", {}, "private"),
        member("left", {}, "supergroup"),
        member("left", {}, "channel", 777),
    ]) await handle(update);
    expect(calls).toEqual([]);
    expect(replies).toEqual([]);
});
