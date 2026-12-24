import { useTranslations } from "next-intl";

/** A checkbox named "public", for a form. */
export function PublicPicker({ ticked }: { ticked: boolean }) {
    const t = useTranslations("privateLeague");
    return (
        <div>
            <label className="flex cursor-pointer items-center gap-3" style={{ minHeight: 44, fontSize: 15, fontWeight: 600 }}>
                <input
                    type="checkbox"
                    name="public"
                    defaultChecked={ticked}
                    aria-describedby="public-hint"
                    style={{ width: 18, height: 18, accentColor: "var(--brand)" }}
                />
                {t("public")}
            </label>
            <p id="public-hint" className="text-ink2" style={{ fontSize: 13, lineHeight: 1.5 }}>{t("publicHint")}</p>
        </div>
    );
}
