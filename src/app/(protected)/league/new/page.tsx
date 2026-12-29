import { requireUser } from "@/app/lib/auth/requireUser";
import { pageTitle } from "@/app/lib/pageTitle";
import { telegramConfig } from "@/app/server/modules/telegram/config";
import NewLeagueForm from "./NewLeagueForm";

export const generateMetadata = pageTitle("privateLeague.newHeading");

export default async function NewLeaguePage() {
    await requireUser();
    return <NewLeagueForm channels={telegramConfig() !== null} />;
}
