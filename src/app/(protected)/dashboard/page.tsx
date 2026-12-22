import { pageTitle } from "@/app/lib/pageTitle";
import { requireUser } from "@/app/lib/auth/requireUser";
import { DashboardService } from "@/app/server/services/auth/DashboardService";
import DashboardClient from "./dashboardClient";

// Per-user dynamic route: getSession() reads cookies(), so this page must never be statically cached.

export const generateMetadata = pageTitle("nav.dashboard");

export default async function DashboardPage() {
    const session = await requireUser();

    const service = new DashboardService();
    const [feed, stats] = await Promise.all([
        service.getDashboardFeed(session.user.userId),
        service.getUserStats(session.user.userId),
    ]);
    return <DashboardClient feed={feed} stats={stats} />;
}
