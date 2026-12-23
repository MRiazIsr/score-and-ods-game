import { useTranslations } from "next-intl";
import { ButtonLink } from "@/app/client/components/ui/Button";

export function NotFoundMessage({ homeHref }: { homeHref: string }) {
    const t = useTranslations("notFound");
    return (
        <div
            className="flex flex-col items-center justify-center text-center"
            style={{ minHeight: "calc(100vh - 64px)", padding: "32px 20px" }}
        >
            <div className="font-hand" style={{ fontSize: 88, lineHeight: 1, color: "var(--brand)" }}>
                404
            </div>
            <h1 className="font-display" style={{ fontSize: 28, fontWeight: 800, marginTop: 12 }}>
                {t("heading")}
            </h1>
            <p style={{ fontSize: 15, lineHeight: 1.5, color: "var(--ink2)", marginTop: 8 }}>{t("text")}</p>
            <ButtonLink href={homeHref} size="lg" className="mt-6">{t("home")}</ButtonLink>
        </div>
    );
}
