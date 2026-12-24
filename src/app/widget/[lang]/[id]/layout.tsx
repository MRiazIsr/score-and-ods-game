import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { isLocale } from "@/i18n/request";
import { widgetTexts } from "../../texts";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** In the language of the website, whatever the visitor has chosen on ours. Who may show it: src/proxy.ts. */
export default async function WidgetLayout({ children, params }: { children: ReactNode; params: Promise<{ lang: string }> }) {
    const { lang } = await params;
    if (!isLocale(lang)) notFound();
    return (
        <NextIntlClientProvider locale={lang} messages={widgetTexts(lang)}>
            <div lang={lang}>{children}</div>
        </NextIntlClientProvider>
    );
}
