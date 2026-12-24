import Image from "next/image";
import { useTranslations } from "next-intl";
import { TOURNAMENT_CODES, TOURNAMENTS, type TournamentCode } from "@/app/server/modules/leagues/tournaments";

/** Checkboxes named "tournaments", for a form. */
export function TournamentPicker({ ticked }: { ticked: TournamentCode[] }) {
    const t = useTranslations("privateLeague");
    return (
        <fieldset>
            <legend className="eyebrow" style={{ marginBottom: 6 }}>{t("tournaments")}</legend>
            <div className="grid gap-2">
                {TOURNAMENT_CODES.map((code) => (
                    <label
                        key={code}
                        className="flex cursor-pointer items-center gap-3"
                        style={{
                            minHeight: 48, padding: "8px 14px", background: "var(--card)", border: "1.5px solid var(--line)", borderRadius: "var(--r-md)",
                            fontSize: 15, fontWeight: 600,
                        }}
                    >
                        <input
                            type="checkbox"
                            name="tournaments"
                            value={code}
                            defaultChecked={ticked.includes(code)}
                            style={{ width: 18, height: 18, accentColor: "var(--brand)" }}
                        />
                        <span className="flex items-center justify-center" style={{ width: 32, height: 32, background: "#FFFFFF", borderRadius: "var(--r-sm)" }}>
                            <Image src={TOURNAMENTS[code].emblem} alt="" width={28} height={28} style={{ width: 28, height: 28, objectFit: "contain" }} />
                        </span>
                        {TOURNAMENTS[code].name}
                    </label>
                ))}
            </div>
        </fieldset>
    );
}
