import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/app/client/components/ui/EmptyState";
import { requireUser } from "@/app/lib/auth/requireUser";
import { pageTitle } from "@/app/lib/pageTitle";
import { weekDates } from "@/app/lib/weekDates";
import { getNhlBets } from "@/app/server/services/nhlBets";
import { NhlBets } from "./NhlBets";

export const generateMetadata = pageTitle("nhl.betsTitle");

export default async function NhlBetsPage() {
    const session = await requireUser();
    const [t, locale] = await Promise.all([getTranslations("nhl"), getLocale()]);
    const data = await getNhlBets(session.user.userId, (week, start) => {
        const dates = weekDates(locale, start);
        return dates ? t("week", { week, dates }) : t("weekOnly", { week });
    });
    if (!data) return <EmptyState text={t("noGames")} />;
    return <NhlBets data={data} currentUserId={session.user.userId} />;
}
