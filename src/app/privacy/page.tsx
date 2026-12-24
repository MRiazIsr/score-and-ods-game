import { NextIntlClientProvider } from "next-intl";
import { getSession } from "@/app/actions/auth";
import { pageTitle } from "@/app/lib/pageTitle";
import { LegalPage } from "@/app/client/components/stadium/LegalPage";
import { isLocale } from "@/i18n/request";

export const generateMetadata = pageTitle("legal.privacy.title");

/** `lang`: the language of the widget the visitor comes from. A language chosen on the site wins. */
export default async function PrivacyPage({ searchParams }: { searchParams: Promise<{ lang?: string | string[] }> }) {
    const lang = String((await searchParams).lang);
    const page = <LegalPage page="privacy" />;
    if (!isLocale(lang) || (await getSession()).locale) return page;
    const messages = (await import(`../../../messages/${lang}.json`)).default;
    return <NextIntlClientProvider locale={lang} messages={messages}><div lang={lang}>{page}</div></NextIntlClientProvider>;
}
