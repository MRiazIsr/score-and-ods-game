import Image from "next/image";
import { TOURNAMENTS, type TournamentCode } from "@/app/server/modules/leagues/tournaments";

/** What a private league competes in. The logos are drawn for a light background, so the plates are white in both themes. */
export function TournamentLabels({ codes }: { codes: TournamentCode[] }) {
    return (
        <span className="flex flex-wrap gap-1.5">
            {codes.map((code) => (
                <span
                    key={code}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap"
                    style={{ background: "#FFFFFF", color: "#0B0F0A", border: "1px solid var(--line)", borderRadius: "var(--r-sm)", padding: "2px 8px 2px 4px", fontSize: 12, fontWeight: 700 }}
                >
                    <Image src={TOURNAMENTS[code].emblem} alt="" width={24} height={24} style={{ width: 24, height: 24, objectFit: "contain" }} />
                    {TOURNAMENTS[code].name}
                </span>
            ))}
        </span>
    );
}
