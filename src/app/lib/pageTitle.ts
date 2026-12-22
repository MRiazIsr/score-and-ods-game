import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

/** `export const generateMetadata = pageTitle("nav.leagues")`: screen readers announce the title on every page change. */
export const pageTitle = (key: string, rest: Metadata = {}) => async (): Promise<Metadata> => ({
    ...rest,
    title: (await getTranslations())(key),
});
