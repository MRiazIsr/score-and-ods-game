import Image from "next/image";
import { useTranslations } from "next-intl";
import { pictureUrl } from "@/app/lib/leaguePictures";

/** The advertising banner of the channel. It says that it is one, and where it leads. */
export function TgPromo({ picture, url }: { picture: string; url: string }) {
    const t = useTranslations("app");
    const { hostname } = new URL(url);

    const open = (e: React.MouseEvent) => {
        const app = window.Telegram?.WebApp;
        if (!app) return; // an ordinary link then
        e.preventDefault();
        if (hostname === "t.me") app.openTelegramLink(url);
        else app.openLink(url);
    };

    return (
        <a href={url} target="_blank" rel="noopener noreferrer sponsored" onClick={open} className="card block overflow-hidden">
            <span className="relative block aspect-[3/1]">
                <Image src={pictureUrl(picture)!} alt="" fill unoptimized loading="eager" style={{ objectFit: "contain" }} />
            </span>
            <span className="block truncate px-3 py-1.5 text-ink2" style={{ fontSize: 13 }}>{t("promo", { site: hostname.replace(/^www\./, "") })}</span>
        </a>
    );
}
