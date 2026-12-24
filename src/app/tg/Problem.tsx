import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/app/client/components/ui/Button";
import type { Failure } from "./useLeague";

export function Problem({ failure, retry }: { failure: Failure; retry: () => void | Promise<void> }) {
    const t = useTranslations("app");
    const [pending, start] = useTransition();
    return (
        <div className="card text-center" style={{ padding: "24px 20px", fontSize: 15, lineHeight: 1.45 }}>
            <p role="alert">{t(`failure.${failure}`)}</p>
            {(failure === "network" || failure === "tooMany") && (
                <Button variant="outline" className="mt-3" pending={pending} onClick={() => start(retry)}>{t("retry")}</Button>
            )}
        </div>
    );
}
