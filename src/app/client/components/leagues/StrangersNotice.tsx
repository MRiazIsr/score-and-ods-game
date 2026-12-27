import { useTranslations } from "next-intl";

/** Before joining: in the league of a channel, or one with a widget on a website, strangers see the name too. The title of `channel` is null while none is connected. */
export function StrangersNotice({ channel, widget }: { channel: { title: string | null } | null; widget: boolean }) {
    const t = useTranslations("privateLeague");
    if (!channel && !widget) return null;
    return (
        <p className="text-ink2" style={{ fontSize: 13, lineHeight: 1.45, marginBottom: 8, overflowWrap: "anywhere" }}>
            {channel && (channel.title ? t("channel.notice", { channel: channel.title }) : t("channel.noticeNew"))}
            {widget && ` ${t("widget.notice")}`}
        </p>
    );
}
