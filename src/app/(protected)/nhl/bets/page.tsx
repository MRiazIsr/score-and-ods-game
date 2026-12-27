import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/app/client/components/ui/EmptyState";
import { requireUser } from "@/app/lib/auth/requireUser";
import { nhlWeekLabel } from "@/app/lib/nhlWeekLabel";
import { pageTitle } from "@/app/lib/pageTitle";
import { getNhlBets } from "@/app/server/services/nhlBets";
import { NhlBets } from "./NhlBets";

export const generateMetadata = pageTitle("nhl.betsTitle");

export default async function NhlBetsPage() {
    const session = await requireUser();
    const [t, label] = await Promise.all([getTranslations("nhl"), nhlWeekLabel()]);
    const data = await getNhlBets(session.user.userId, label);
    if (!data) return <EmptyState text={t("noGames")} />;
    return <NhlBets data={data} currentUserId={session.user.userId} />;
}
