import { useCallback } from "react";
import { unstable_isUnrecognizedActionError } from "next/navigation";
import { useTranslations } from "next-intl";

/** The text for an action that threw. A page opened before a deploy can call an action that is gone: there only a reload helps. */
export function useFailure() {
    const t = useTranslations("common");
    return useCallback((err: unknown, text: string) => (unstable_isUnrecognizedActionError(err) ? t("siteUpdated") : text), [t]);
}
