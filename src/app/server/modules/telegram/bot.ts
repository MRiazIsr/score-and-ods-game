import { createTranslator } from "next-intl";
import { z } from "zod";
import ru from "../../../../../messages/telegram.ru.json";
import { channelLeagueRepository } from "@/app/server/db/repositories/channelLeagueRepository";
import type { BotApi } from "./botApi";

const t = createTranslator({ locale: "ru", messages: ru, namespace: "bot" });

const chat = z.object({ id: z.number().int(), type: z.string(), title: z.string().optional(), username: z.string().optional() });
const from = z.object({ id: z.number().int(), is_bot: z.boolean() });
const chatMember = z.object({ user: z.object({ id: z.number() }), status: z.string(), can_post_messages: z.boolean().optional() });
const updateSchema = z.object({
    message: z.object({ chat, from, text: z.string().optional() }).optional(),
    my_chat_member: z.object({ chat, from, old_chat_member: chatMember, new_chat_member: chatMember }).optional(),
});

const mayPost = ({ status, can_post_messages }: z.infer<typeof chatMember>) =>
    status === "creator" || (status === "administrator" && can_post_messages === true);

/** Opens the choice of a channel in Telegram and makes the bot its administrator. Only a link can do that from a button in a message. */
const chooseChannel = (username: string) => ({
    inline_keyboard: [[{ text: t("chooseButton"), url: `https://t.me/${username}?startchannel&admin=post_messages` }]],
});

type Leagues = Pick<typeof channelLeagueRepository, "claimConnectCode" | "bindChannel" | "disconnect">;

/** One update of the webhook. Telegram may repeat it, and a repeat must be harmless. */
export async function handleUpdate(
    update: unknown, bot: BotApi, username: string, leagues: Leagues = channelLeagueRepository, now = new Date(),
): Promise<void> {
    const parsed = updateSchema.safeParse(update);
    if (!parsed.success) return;
    const { message, my_chat_member: member } = parsed.data;

    if (member) {
        const { chat: channel, from: admin, old_chat_member: old, new_chat_member: current } = member;
        if (channel.type !== "channel" || current.user.id !== bot.botId) return;
        if (!mayPost(current)) {
            // The update may be an old one that is delivered late, after the channel was connected again.
            if ((await bot.canPost(channel.id, bot.botId)) === "no") await leagues.disconnect(channel.id);
            return;
        }
        // Only an administrator of the channel can give this right, so nobody else gets here.
        const title = channel.title ?? t("channel");
        const bound = await leagues.bindChannel(String(admin.id), { id: channel.id, title, username: channel.username ?? null }, now);
        // The keyboard is of an earlier version of the bot.
        if (bound.ok) return bot.reply(admin.id, t("connected", { league: bound.name, channel: title }), { remove_keyboard: true });
        if (bound.reason === "taken") return bot.reply(admin.id, t("taken"));
        // Without a code it can also be a change of other rights in a channel that is connected.
        if (!mayPost(old)) await bot.reply(admin.id, t("oldCode"));
        return;
    }

    if (!message || message.chat.type !== "private" || message.from.is_bot) return;
    const answer = (text: string, keyboard?: unknown) => bot.reply(message.chat.id, text, keyboard);
    const code = /^\/start(?:@\w+)?\s+(\S+)$/.exec(message.text ?? "")?.[1];
    if (!code) return answer(t("about"));
    const claimed = /^[a-z0-9]{10}$/.test(code) && (await leagues.claimConnectCode(code, String(message.from.id), now));
    return claimed ? answer(t("choose", { league: claimed.name }), chooseChannel(username)) : answer(t("oldCode"));
}
