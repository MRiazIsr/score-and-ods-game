import { useTranslations } from "next-intl";

export function Spinner() {
    const t = useTranslations("aria");
    return (
        <div role="status" className="flex justify-center" style={{ padding: "60px 0" }}>
            <div
                className="animate-spin"
                style={{ width: 36, height: 36, borderRadius: 18, border: "3px solid var(--line)", borderTopColor: "var(--brand)" }}
            />
            <span className="sr-only">{t("loading")}</span>
        </div>
    );
}
