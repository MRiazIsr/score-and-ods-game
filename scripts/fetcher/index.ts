/**
 * Fetcher entry point — runs one full sync cycle across all tracked competitions and NHL,
 * and exits. Designed to be invoked by a systemd-timer (hourly) on the VPS.
 *
 * Build: `npm run fetcher:build` → dist/fetcher/index.js
 * Run:   `node dist/fetcher/index.js`
 */
import { createApiClient, describeError, loadConfig } from "./apiClient";
import { syncCompetition } from "./syncCompetition";
import { syncOdds } from "./syncOdds";
import { getNhlSchedule, syncNhl } from "./syncNhl";
import { CompetitionsEntity } from "@/app/server/entities/CompetitionsEntity";
import { prisma } from "@/app/server/db/client";
import { betRepository } from "@/app/server/db/repositories/betRepository";

async function main(): Promise<number> {
    const config = loadConfig();
    const api = createApiClient(config);

    const ids = CompetitionsEntity.competitionsIdArray;
    console.log(`[fetcher] starting sync for ${ids.length} competitions: ${ids.join(", ")}`);

    let failures = 0;
    for (const cid of ids) {
        try {
            await syncCompetition(api, cid);
        } catch (e) {
            failures++;
            console.error(`[fetcher] competition ${cid} failed:`, describeError(e));
        }
    }

    // The betting game comes last and on its own: a failure here must not stop the match sync.
    for (const cid of ids) {
        try {
            await syncOdds(cid);
        } catch (e) {
            failures++;
            console.error(`[fetcher] odds ${cid} failed:`, describeError(e));
        }
    }
    try {
        const opened = await betRepository.openRounds();
        const settled = await betRepository.settleSlips();
        console.log(`[bets] opened ${opened} rounds, settled ${settled} slips`);
    } catch (e) {
        failures++;
        console.error("[fetcher] bets failed:", e);
    }

    try {
        await syncNhl(getNhlSchedule);
    } catch (e) {
        failures++;
        console.error("[fetcher] nhl failed:", describeError(e));
    }

    console.log(`[fetcher] done; ${failures} failed`);
    return failures === 0 ? 0 : 1;
}

main()
    .then((code) => {
        return prisma.$disconnect().then(() => process.exit(code));
    })
    .catch((err) => {
        console.error("[fetcher] fatal error:", err);
        return prisma.$disconnect().then(() => process.exit(2));
    });
