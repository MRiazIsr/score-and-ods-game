import { useTranslations } from "next-intl";

/** Before joining: in a channel league strangers see the name too. `title` is null while no channel is connected. */
export function ChannelNotice({ title }: { title: string | null }) {
    const t = useTranslations("privateLeague.channel");
    return (
        <p className="text-ink2" style={{ fontSize: 13, lineHeight: 1.45, marginBottom: 8, overflowWrap: "anywhere" }}>
            {title ? t("notice", { channel: title }) : t("noticeNew")}
        </p>
    );
}
