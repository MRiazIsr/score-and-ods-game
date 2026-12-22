import type { Metadata } from "next";
import { createTranslator } from "next-intl";
import ru from "../../../../messages/ru.json";
import { logError } from "@/app/lib/errors";
import { matchRepository, type MatchWithTeams } from "@/app/server/db/repositories/matchRepository";
import { competitionRepository } from "@/app/server/db/repositories/competitionRepository";

/**
 * Link previews are fetched by messengers, which have no session, and are cached for everyone.
 * So they are always in the default language and show Moscow time, labelled as such.
 */
export const tShare = createTranslator({ locale: "ru", messages: ru, namespace: "share" });

/** Stages whose matchday number means something; knockout legs are also numbered 1 and 2. */
const STAGES_WITH_ROUNDS = ["", "REGULAR_SEASON", "LEAGUE_STAGE", "GROUP_STAGE"];

interface ShareTeam {
    name: string;
    tla: string;
    crest: string | null;
}

export interface MatchShare {
    home: ShareTeam;
    away: ShareTeam;
    /** "Premier League · Тур 17" */
    competition: string;
    /** "23 декабря, 03:43 МСК" */
    kickoff: string;
    /** Final score only: previews are cached, so a live one would be wrong within minutes. */
    score: { home: number; away: number } | null;
    open: boolean;
}

export function toMatchShare(match: MatchWithTeams, competitionName: string, now = new Date()): MatchShare {
    const team = (t: MatchWithTeams["homeTeam"]): ShareTeam => ({
        name: t.shortName || t.name,
        tla: (t.tla || t.name).slice(0, 3).toUpperCase(),
        crest: t.crestUrl,
    });
    const home = match.homeScoreReg ?? match.homeScoreFt;
    const away = match.awayScoreReg ?? match.awayScoreFt;
    const hasRound = match.matchday && STAGES_WITH_ROUNDS.includes(match.stage ?? "");
    const date = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", timeZone: "Europe/Moscow" });
    const time = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Moscow" });
    return {
        home: team(match.homeTeam),
        away: team(match.awayTeam),
        competition: hasRound
            ? `${competitionName} · ${tShare("round", { matchday: String(match.matchday) })}`
            : competitionName,
        kickoff: tShare("kickoff", { date: date.format(match.utcDate), time: time.format(match.utcDate) }),
        score: match.status === "FINISHED" && home !== null && away !== null ? { home, away } : null,
        open: (match.status === "SCHEDULED" || match.status === "TIMED") && match.utcDate > now,
    };
}

export async function getMatchShare(id: number): Promise<MatchShare | null> {
    if (!Number.isInteger(id) || id <= 0 || id > 2_147_483_647) return null;
    const match = await matchRepository.findById(id);
    if (!match) return null;
    const competition = await competitionRepository.findById(match.competitionId);
    return toMatchShare(match, competition?.name ?? "");
}

export function previewMetadata(title: string, description: string, image: string): Metadata {
    const images = [{ url: image, width: 1200, height: 630, alt: title }];
    return {
        openGraph: { type: "website", siteName: "Pick The Score", locale: "ru_RU", title, description, images },
        twitter: { card: "summary_large_image", title, description, images },
    };
}

/** Preview of a link to a match. Empty (the site's own preview is used) when there is no such match. */
export async function matchPreviewMetadata(id: number): Promise<Metadata> {
    try {
        const share = await getMatchShare(id);
        if (!share) return {};
        const { home, away, score, open, competition, kickoff } = share;
        const title = score
            ? `${home.name} ${score.home}:${score.away} ${away.name}`
            : `${home.name} – ${away.name}`;
        const call = tShare(score ? "finished" : open ? "open" : "started");
        // The state is in the URL, so caches ask for a new picture once it changes.
        const state = score ? `${score.home}-${score.away}` : open ? "open" : "started";
        return previewMetadata(title, `${competition} · ${kickoff}. ${call}`, `/og/${id}.png?s=${state}`);
    } catch (err) {
        logError("matchShare.metadata", err, { matchId: id });
        return {};
    }
}
