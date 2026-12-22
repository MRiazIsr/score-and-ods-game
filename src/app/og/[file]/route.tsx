import { readFile } from "fs/promises";
import { join } from "path";
import { ImageResponse } from "next/og";
import { logError } from "@/app/lib/errors";
import { clientIpOf, consumeRateLimit } from "@/app/lib/rateLimit";
import { getMatchShare, tShare, type MatchShare } from "@/app/server/services/matchShare";

/** Drawing one takes CPU time, and the app has a single core. Repeats are answered by caches. */
const PICTURES_PER_IP = 60;
const WINDOW_MS = 60_000;

const CREST_HOST = "crests.football-data.org";
const CREST_MAX_BYTES = 500_000;

// The renderer knows no CSS variables: these are --paper, --card, --ink, --ink2, --line, --brand, --brand-ink.
const C = { paper: "#F4F2EC", card: "#FFFFFF", ink: "#0B0F0A", ink2: "#4A5148", line: "#E4E1D6", brand: "#1E3A8A", red: "#9D0010" };
const DISPLAY = "Space Grotesk, Space Grotesk Ext, Onest";

// The renderer reads neither woff2 nor variable fonts, so it has its own files.
// Also listed in next.config.ts, which copies them into the production image.
const FONTS = [
    ["Inter", 600, "inter-latin-600"],
    ["Inter Ext", 600, "inter-latin-ext-600"],
    ["Inter Cyrillic", 600, "inter-cyrillic-600"],
    ["Space Grotesk", 700, "space-grotesk-latin-700"],
    ["Space Grotesk Ext", 700, "space-grotesk-latin-ext-700"],
    ["Onest", 700, "onest-cyrillic-700"],
] as const;

let fonts: Promise<{ name: string; weight: 600 | 700; data: Buffer }[]> | undefined;
const loadFonts = () =>
    (fonts ??= Promise.all(
        FONTS.map(async ([name, weight, file]) => ({
            name,
            weight,
            data: await readFile(join(process.cwd(), "src/app/fonts/og", `${file}.woff`)),
        })),
    ));

/** The crest as a data URL; null (the card shows the team's code) when it cannot be had quickly. */
async function loadCrest(url: string | null): Promise<string | null> {
    try {
        if (!url || new URL(url).hostname !== CREST_HOST) return null;
        const res = await fetch(url, { signal: AbortSignal.timeout(3000), redirect: "error" });
        const type = res.headers.get("content-type")?.split(";")[0] ?? "";
        if (!res.ok || !["image/png", "image/svg+xml", "image/jpeg"].includes(type)) return null;
        const body = Buffer.from(await res.arrayBuffer());
        return body.length > CREST_MAX_BYTES ? null : `data:${type};base64,${body.toString("base64")}`;
    } catch {
        return null;
    }
}

function Logo() {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontFamily: DISPLAY, fontSize: 38, color: C.ink }}>
            <svg width="56" height="56" viewBox="0 0 32 32">
                <circle cx="16" cy="16" r="16" fill={C.red} />
                <rect x="6.72" y="6.72" width="18.56" height="18.56" rx="8.96" fill="none" stroke="#fff" strokeWidth="1.7" />
                <line x1="16" y1="0" x2="16" y2="32" stroke="#fff" strokeWidth="1.7" />
            </svg>
            Pick The Score
        </div>
    );
}

function Team({ name, tla, crest }: { name: string; tla: string; crest: string | null }) {
    return (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 380 }}>
            <div
                style={{
                    display: "flex", alignItems: "center", justifyContent: "center", width: 168, height: 168,
                    borderRadius: 28, background: crest ? C.card : C.paper, fontFamily: DISPLAY, fontSize: 56, color: C.ink,
                }}
            >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {crest ? <img src={crest} alt="" width={156} height={156} style={{ objectFit: "contain" }} /> : tla}
            </div>
            <div
                style={{
                    display: "flex", justifyContent: "center", textAlign: "center", marginTop: 20,
                    fontFamily: DISPLAY, fontSize: name.length > 14 ? 38 : 48, lineHeight: 1.1, color: C.ink,
                }}
            >
                {name}
            </div>
        </div>
    );
}

function ScoreBox({ value }: { value: number | null }) {
    return (
        <div
            style={{
                display: "flex", alignItems: "center", justifyContent: "center", width: 104, height: 124, borderRadius: 16,
                border: `5px solid ${value === null ? C.red : C.ink}`, fontFamily: DISPLAY, fontSize: 76, color: value === null ? C.red : C.ink,
            }}
        >
            {value ?? "?"}
        </div>
    );
}

function MatchCard({ share, crests }: { share: MatchShare; crests: (string | null)[] }) {
    const { home, away, score, open } = share;
    return (
        <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: C.paper, padding: "40px 56px 0", fontFamily: "Inter, Inter Ext, Inter Cyrillic" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <Logo />
                <div style={{ display: "flex", fontSize: 30, color: C.ink2 }}>{share.competition}</div>
            </div>
            <div
                style={{
                    display: "flex", alignItems: "center", justifyContent: "space-between", flex: 1, margin: "32px 0 36px",
                    background: C.card, border: `2px solid ${C.line}`, borderRadius: 28, padding: "0 28px",
                }}
            >
                <Team {...home} crest={crests[0]} />
                <div style={{ display: "flex", alignItems: "center", gap: 16, fontFamily: DISPLAY, fontSize: 60, color: C.ink2 }}>
                    <ScoreBox value={score?.home ?? null} />:<ScoreBox value={score?.away ?? null} />
                </div>
                <Team {...away} crest={crests[1]} />
            </div>
            <div
                style={{
                    display: "flex", justifyContent: "space-between", alignItems: "center", margin: "0 -56px", padding: "0 56px", height: 104,
                    background: C.brand, color: "#fff", fontSize: 34,
                }}
            >
                <div style={{ display: "flex", fontFamily: DISPLAY, fontSize: 38 }}>
                    {tShare(score ? "finished" : open ? "open" : "started")}
                </div>
                <div style={{ display: "flex" }}>{share.kickoff}</div>
            </div>
        </div>
    );
}

function SiteCard() {
    const rules = [
        [3, tShare("exact")],
        [2, tShare("goalDiff")],
        [1, tShare("outcome")],
    ] as const;
    return (
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", height: "100%", background: C.paper, padding: "52px 64px", fontFamily: "Inter, Inter Ext, Inter Cyrillic" }}>
            <Logo />
            <div style={{ display: "flex", flexDirection: "column", fontFamily: DISPLAY, fontSize: 88, lineHeight: 1.08, letterSpacing: -2 }}>
                <div style={{ display: "flex", color: C.brand }}>{tShare("siteBlue")}</div>
                <div style={{ display: "flex", color: C.red }}>{tShare("siteRed")}</div>
            </div>
            <div style={{ display: "flex", gap: 20 }}>
                {rules.map(([pts, label]) => (
                    <div
                        key={pts}
                        style={{ display: "flex", alignItems: "center", gap: 18, flex: 1, background: C.card, border: `2px solid ${C.line}`, borderRadius: 20, padding: "22px 26px" }}
                    >
                        <div style={{ display: "flex", fontFamily: DISPLAY, fontSize: 60, color: C.brand }}>+{pts}</div>
                        <div style={{ display: "flex", flex: 1, fontSize: 30, lineHeight: 1.2, color: C.ink }}>{label}</div>
                    </div>
                ))}
            </div>
        </div>
    );
}

/** `/og/default.png` is the site's picture, `/og/<match id>.png` a match's. */
export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
    const name = /^(default|\d{1,10})\.png$/.exec((await params).file)?.[1];
    if (!name) return new Response("Not found", { status: 404 });

    const limit = consumeRateLimit(`og:${clientIpOf(request)}`, PICTURES_PER_IP, WINDOW_MS);
    if (!limit.allowed) {
        return new Response("Too many requests", { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } });
    }

    try {
        const share = name === "default" ? null : await getMatchShare(Number(name));
        if (name !== "default" && !share) return new Response("Not found", { status: 404 });
        const card = share ? (
            <MatchCard share={share} crests={await Promise.all([loadCrest(share.home.crest), loadCrest(share.away.crest)])} />
        ) : (
            <SiteCard />
        );
        const image = new ImageResponse(card, { width: 1200, height: 630, fonts: await loadFonts() });
        // Read here, so that a drawing error becomes a 500 and not a cached broken picture.
        return new Response(await image.arrayBuffer(), {
            headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600" },
        });
    } catch (err) {
        logError("og", err, { file: name });
        return new Response("Could not draw the picture", { status: 500 });
    }
}
