import { pageTitle } from "@/app/lib/pageTitle";
import { requireUser } from "@/app/lib/auth/requireUser";
import { DashboardService } from "@/app/server/services/auth/DashboardService";
import { feedRepository } from "@/app/server/db/repositories/feedRepository";
import { getHomeFeed } from "@/app/server/services/homeFeed";
import { getFriendLeagues } from "@/app/server/services/friendLeagues";
import { telegramConfig } from "@/app/server/telegram/config";
import DashboardClient from "./dashboardClient";

// Per-user dynamic route: getSession() reads cookies(), so this page must never be statically cached.

export const generateMetadata = pageTitle("nav.dashboard");

export default async function DashboardPage() {
    const session = await requireUser();

    const [feed, teams, stats, friendLeagues] = await Promise.all([
        getHomeFeed(session.user.userId),
        feedRepository.teams(),
        new DashboardService().getUserStats(session.user.userId),
        getFriendLeagues(session.user.userId),
    ]);
    return <DashboardClient feed={feed} teams={teams} stats={stats} friendLeagues={friendLeagues} channels={telegramConfig() !== null} />;
}
