import { createTranslator } from "next-intl";
import { z } from "zod";
import ru from "../../../../messages/telegram.ru.json";
import { channelLeagueRepository } from "../db/repositories/channelLeagueRepository";
import type { BotApi } from "../telegram/botApi";

const t = createTranslator({ locale: "ru", messages: ru, namespace: "bot" });

const chat = z.object({ id: z.number().int(), type: z.string() });
const updateSchema = z.object({
    message: z.object({
        chat,
        from: z.object({ id: z.number().int(), is_bot: z.boolean() }),
        text: z.string().optional(),
        chat_shared: z.object({
            request_id: z.number(), chat_id: z.number().int(), title: z.string().optional(), username: z.string().optional(),
        }).optional(),
    }).optional(),
    my_chat_member: z.object({
        chat,
        new_chat_member: z.object({ user: z.object({ id: z.number() }), status: z.string(), can_post_messages: z.boolean().optional() }),
    }).optional(),
});

/** Telegram wants every field of ChatAdministratorRights. */
const RIGHTS = {
    is_anonymous: false, can_manage_chat: true, can_delete_messages: false, can_manage_video_chats: false,
    can_restrict_members: false, can_promote_members: false, can_change_info: false, can_invite_users: false,
    can_post_stories: false, can_edit_stories: false, can_delete_stories: false, can_post_messages: true,
};

const chooseChannel = () => ({
    keyboard: [[{
        text: t("chooseButton"),
        request_chat: {
            request_id: 1, chat_is_channel: true, request_title: true, request_username: true,
            // The person must be able to add an administrator, or Telegram cannot give the bot its right.
            user_administrator_rights: { ...RIGHTS, can_promote_members: true },
            bot_administrator_rights: RIGHTS,
        },
    }]],
    resize_keyboard: true,
    one_time_keyboard: true,
});

type Leagues = Pick<typeof channelLeagueRepository, "claimConnectCode" | "bindChannel" | "disconnect">;

/** One update of the webhook. Telegram may repeat it, and a repeat must be harmless. */
export async function handleUpdate(
    update: unknown, bot: BotApi, leagues: Leagues = channelLeagueRepository, now = new Date(),
): Promise<void> {
    const parsed = updateSchema.safeParse(update);
    if (!parsed.success) return;
    const { message, my_chat_member: member } = parsed.data;

    if (member) {
        const { user, status, can_post_messages } = member.new_chat_member;
        const mayPost = status === "creator" || (status === "administrator" && can_post_messages === true);
        if (member.chat.type !== "channel" || user.id !== bot.botId || mayPost) return;
        // The update may be an old one that is delivered late, after the channel was connected again.
        if ((await bot.canPost(member.chat.id, bot.botId)) === "no") await leagues.disconnect(member.chat.id);
        return;
    }

    if (!message || message.chat.type !== "private" || message.from.is_bot) return;
    const person = message.from.id;
    const answer = (text: string, keyboard?: unknown) => bot.reply(message.chat.id, text, keyboard);

    const shared = message.chat_shared;
    if (shared) {
        if (shared.request_id !== 1) return;
        // The bot first: Telegram promises to tell about other people only to an administrator.
        const botMay = await bot.canPost(shared.chat_id, bot.botId);
        if (botMay !== "yes") return answer(t(botMay === "no" ? "botCannotPost" : "noAnswer"));
        const personMay = await bot.canPost(shared.chat_id, person);
        if (personMay !== "yes") return answer(t(personMay === "no" ? "notAdmin" : "noAnswer"));
        const username = shared.username ?? null;
        const title = shared.title ?? (username ? `@${username}` : t("channel"));
        const bound = await leagues.bindChannel(String(person), { id: shared.chat_id, title, username }, now);
        if (!bound.ok) return answer(t(bound.reason === "taken" ? "taken" : "oldCode"));
        return answer(t("connected", { league: bound.name, channel: title }), { remove_keyboard: true });
    }

    const code = /^\/start(?:@\w+)?\s+(\S+)$/.exec(message.text ?? "")?.[1];
    if (!code) return answer(t("about"));
    const claimed = /^[a-z0-9]{10}$/.test(code) && (await leagues.claimConnectCode(code, String(person), now));
    return claimed ? answer(t("choose", { league: claimed.name }), chooseChannel()) : answer(t("oldCode"));
}
