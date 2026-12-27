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
const leagues: NonNullable<Parameters<typeof handleUpdate>[2]> = {
    claimConnectCode: async (...args) => { calls.push(["claim", ...args]); return claimed; },
    bindChannel: async (...args) => { calls.push(["bind", ...args]); return bound; },
    disconnect: async (...args) => { calls.push(["disconnect", ...args]); },
};
const handle = (update: unknown) => handleUpdate(update, bot, leagues, NOW);

const from = { id: PERSON, is_bot: false, first_name: "Ivan" };
const message = (fields: object) => ({ update_id: 1, message: { message_id: 1, from, chat: { id: PERSON, type: "private" }, ...fields } });
const shared = (fields: object = { title: "Hockey", username: "hockey" }) =>
    message({ chat_shared: { request_id: 1, chat_id: CHANNEL, ...fields } });
const member = (status: string, extra: object = {}, type = "channel", id = BOT) => ({
    update_id: 1,
    my_chat_member: { chat: { id: CHANNEL, type }, from, new_chat_member: { user: { id, is_bot: true }, status, ...extra } },
});

test("a claimed code is answered with the button that chooses a channel", async () => {
    await handle(message({ text: `/start ${CODE}` }));
    expect(calls).toEqual([["claim", CODE, "42", NOW]]);
    const rights = {
        is_anonymous: false, can_manage_chat: true, can_delete_messages: false, can_manage_video_chats: false,
        can_restrict_members: false, can_promote_members: false, can_change_info: false, can_invite_users: false,
        can_post_stories: false, can_edit_stories: false, can_delete_stories: false, can_post_messages: true,
    };
    expect(replies).toEqual([{
        chatId: PERSON,
        text: "Выбери канал для лиги «Ice <b>». Я попрошу только право публиковать сообщения.",
        keyboard: {
            keyboard: [[{
                text: "Выбрать канал",
                request_chat: {
                    request_id: 1, chat_is_channel: true, request_title: true, request_username: true,
                    user_administrator_rights: { ...rights, can_promote_members: true },
                    bot_administrator_rights: rights,
                },
            }]],
            resize_keyboard: true,
            one_time_keyboard: true,
        },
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

test("a chosen channel is bound after both rights are checked", async () => {
    await handle(shared());
    expect(calls).toEqual([
        ["canPost", CHANNEL, BOT], ["canPost", CHANNEL, PERSON],
        ["bind", "42", { id: CHANNEL, title: "Hockey", username: "hockey" }, NOW],
    ]);
    expect(replies).toEqual([{
        chatId: PERSON,
        text: "Готово! Лига «Ice <b>» подключена к каналу «Hockey». Остальное настраивается на сайте.",
        keyboard: { remove_keyboard: true },
    }]);
});

test("a channel without a title is named by its username, or plainly", async () => {
    await handle(shared({ username: "hockey" }));
    await handle(shared({}));
    expect(calls.filter(([name]) => name === "bind").map((c) => c[2])).toEqual([
        { id: CHANNEL, title: "@hockey", username: "hockey" }, { id: CHANNEL, title: "Канал", username: null },
    ]);
});

test("a bot that may not post says so, without asking about the person", async () => {
    may[BOT] = "no";
    await handle(shared());
    expect(calls).toEqual([["canPost", CHANNEL, BOT]]);
    expect(replies).toEqual([{ chatId: PERSON, text: "У меня нет права публиковать сообщения в этом канале. Дай мне это право и выбери канал ещё раз.", keyboard: undefined }]);
});

test("a person who may not post in the channel is refused", async () => {
    may[PERSON] = "no";
    await handle(shared());
    expect(calls.map(([name]) => name)).toEqual(["canPost", "canPost"]);
    expect(replies).toEqual([{ chatId: PERSON, text: "Подключить канал может только его администратор с правом публиковать сообщения.", keyboard: undefined }]);
});

test("no answer about the rights is said as it is, and the code is kept", async () => {
    for (const id of [BOT, PERSON]) {
        may = { [PERSON]: "yes", [BOT]: "yes", [id]: "unknown" };
        await handle(shared());
    }
    expect(calls.filter(([name]) => name === "bind")).toEqual([]);
    const text = "Telegram сейчас не отвечает. Попробуй ещё раз через минуту.";
    expect(replies.map((r) => r.text)).toEqual([text, text]);
});

test("a taken channel and an old code say why", async () => {
    bound = { ok: false, reason: "taken" };
    await handle(shared());
    bound = { ok: false, reason: "noCode" };
    await handle(shared());
    expect(replies.map((r) => [r.text, r.keyboard])).toEqual([
        ["В этом канале уже идёт другая лига. Выбери другой канал или сначала убери меня из администраторов этого канала.", undefined],
        [OLD, undefined],
    ]);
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
        message({ chat: { id: -5, type: "supergroup" }, chat_shared: { request_id: 1, chat_id: CHANNEL } }),
        message({ text: `/start ${CODE}`, from: { ...from, is_bot: true } }),
        message({ chat_shared: { request_id: 2, chat_id: CHANNEL } }),
        member("administrator", { can_post_messages: true }),
        member("creator"),
        member("left", {}, "private"),
        member("left", {}, "supergroup"),
        member("left", {}, "channel", 777),
    ]) await handle(update);
    expect(calls).toEqual([]);
    expect(replies).toEqual([]);
});
