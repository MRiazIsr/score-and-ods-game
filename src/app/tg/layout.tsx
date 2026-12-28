import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { telegramConfig } from "@/app/server/modules/telegram/config";
import { app, prizes } from "../../../messages/telegram.ru.json";

export const metadata: Metadata = {
    title: { absolute: app.title },
    robots: { index: false, follow: false },
};

/** The mini app. Russian only, whatever language the site has: the root layout sets that one on <html>. */
export default function TgLayout({ children }: { children: ReactNode }) {
    if (!telegramConfig()) notFound();

    return (
        // aria.loading is for the Spinner of the site
        <NextIntlClientProvider locale="ru" messages={{ app, prizes, aria: { loading: app.loading } }}>
            <script async src="https://telegram.org/js/telegram-web-app.js" />
            <div lang="ru">{children}</div>
        </NextIntlClientProvider>
    );
}
