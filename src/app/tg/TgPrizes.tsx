import { PrizeBoard } from "@/app/client/components/leagues/PrizeBoard";
import { Spinner } from "@/app/client/components/ui/Spinner";
import type { PrizeView } from "@/app/server/services/prizes";
import { Problem } from "./Problem";
import { useLeague } from "./useLeague";
import type { Telegram } from "./useTelegram";

export function TgPrizes({ telegram }: { telegram: Telegram }) {
    const { data, failure, load } = useLeague<{ periods: PrizeView }>(telegram, "/prizes");

    const problem = failure && <Problem failure={failure} retry={load} />;
    if (!data) return problem ?? <Spinner />;
    return (
        <>
            {problem}
            <PrizeBoard periods={data.periods} />
        </>
    );
}
