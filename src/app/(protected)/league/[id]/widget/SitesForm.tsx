"use client";

import { useTranslations } from "next-intl";
import type { LeagueActionState } from "@/app/actions/leagues";
import { SaveForm } from "@/app/client/components/leagues/SaveForm";

/** The websites that may show the widget, one in a line. Saving the first one switches it on. */
export function SitesForm({ save, sites }: { save: (raw: string) => Promise<LeagueActionState>; sites: string[] }) {
    const t = useTranslations("privateLeague.widget");
    return (
        <div>
            <SaveForm save={(form) => save(String(form.get("sites")))} button={t(sites.length ? "sites.save" : "sites.on")} saved={t("sites.saved")}>
                <textarea
                    key={sites.join()} // shows the addresses as they were saved
                    name="sites"
                    rows={Math.max(2, sites.length + 1)}
                    defaultValue={sites.join("\n")}
                    aria-label={t("sites.heading")}
                    placeholder="site.com"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    className="w-full p-3"
                    style={{ fontSize: 16, background: "var(--card)", border: "1.5px solid var(--field-line)", borderRadius: "var(--r-md)" }}
                />
            </SaveForm>
        </div>
    );
}
