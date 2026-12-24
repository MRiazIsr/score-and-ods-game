import { PrizeBoard } from "@/app/client/components/leagues/PrizeBoard";
import { Spinner } from "@/app/client/components/ui/Spinner";
import type { PrizeView } from "@/app/server/services/prizes";
import { Problem } from "./Problem";
import { type Access, useLeague } from "./useLeague";

export function TgPrizes({ access }: { access: Access }) {
    const { data, failure, load } = useLeague<PrizeView>(access, "/prizes");

    const problem = failure && <Problem failure={failure} retry={load} />;
    if (!data) return problem ?? <Spinner />;
    return (
        <>
            {problem}
            <PrizeBoard view={data} />
        </>
    );
}
