"use client";

import { useState } from "react";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import { Segmented } from "@/app/client/components/ui/Segmented";
import { useHydrated } from "@/app/client/lib/useHydrated";
import { type Look, lookColors } from "@/app/lib/look";
import type { Face, League } from "@/app/tg/picks";
import { TgGames } from "@/app/tg/TgGames";
import { TgHeader } from "@/app/tg/TgHeader";
import { TgPromo } from "@/app/tg/TgPromo";
import type { Answer } from "@/app/tg/useLeague";
import { app } from "../../../../../../messages/telegram.ru.json";
import { SCORING_RULES } from "@/app/server/modules/scoring/standard";

interface LookPreviewProps {
    title: string;
    /** The public name of the channel: with it the mini app has a subscribe button. */
    username: string | null;
    avatar: string | null;
    banner: string | null;
    look: Look;
    /** The address of the background picture. */
    picture: string | null;
    promo: NonNullable<Face>["promo"];
    widget?: boolean;
}

/** What the players will see: the real parts of the mini app, in Russian like the app, with example games. */
export function LookPreview(props: LookPreviewProps) {
    // The games have the time of this browser.
    const hydrated = useHydrated();
    const colors = lookColors(props.look);
    return (
        <NextIntlClientProvider locale="ru" messages={{ app, aria: { loading: app.loading } }}>
            {/* inert: it is a picture of the app, nothing in it can be pressed */}
            <div
                inert
                lang="ru"
                data-look={colors.mode}
                className="relative isolate mx-auto h-[640px] w-full max-w-[375px] overflow-hidden border border-line"
                style={{ ...colors.tokens, background: "var(--backdrop)", color: "var(--ink)", borderRadius: "var(--r-lg)" }}
            >
                {props.picture && <div aria-hidden className="tg-backdrop absolute inset-0 -z-10" style={{ backgroundImage: `url(${props.picture})` }} />}
                {hydrated && <Screen {...props} />}
            </div>
        </NextIntlClientProvider>
    );
}

const DAY_MS = 24 * 3_600_000;

function examples(now: number): Answer<League> {
    const game = (id: number, days: number, home: string, away: string, pick: [number, number] | null, result?: [number, number]) => ({
        id,
        startsAt: new Date(now + days * DAY_MS).toISOString(),
        status: result ? "FINISHED" as const : "SCHEDULED" as const,
        open: !result,
        home: { name: home, logo: "" },
        away: { name: away, logo: "" },
        regulation: result ? { home: result[0], away: result[1] } : null,
        final: null,
        pick: pick && { home: pick[0], away: pick[1] },
        points: result ? SCORING_RULES.exact : null,
    });
    return {
        channel: { title: "", username: null },
        rules: SCORING_RULES,
        joined: false, // so that the button to save is active
        prizes: false,
        skew: 0,
        games: [
            game(1, 1, "Бостон", "Айлендерс", [3, 2]),
            game(2, 1, "Колорадо", "Даллас", null),
            game(3, -1, "Рейнджерс", "Питтсбург", [4, 1], [4, 1]),
        ],
    };
}

function Screen({ title, username, avatar, banner, promo, widget }: LookPreviewProps) {
    const t = useTranslations("app.tab");
    const [league] = useState(() => examples(Date.now()));
    return (
        <div className="grid gap-4 p-4 [&_button]:min-h-11">
            <TgHeader title={title} avatar={avatar} banner={banner} subscribe={username ? () => {} : undefined} />
            {promo.picture && promo.url && <TgPromo picture={promo.picture} url={promo.url} />}
            <Segmented
                ariaLabel={t("label")}
                options={(["games", "table", "rules"] as const).map((id) => ({ id, label: t(id) }))}
                value="games"
                onChange={() => {}}
            />
            <TgGames access={{ initData: "", code: "", tab: "games" }} league={league} change={() => {}} widget={widget ? { fields: () => null, body: () => null } : undefined} />
        </div>
    );
}
