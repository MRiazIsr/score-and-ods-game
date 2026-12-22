import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Inter, Space_Grotesk, Architects_Daughter, JetBrains_Mono } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import "./globals.css";

const inter = Inter({
    variable: "--font-inter",
    subsets: ["latin"],
    weight: ["400", "500", "600", "700", "800"],
});

const spaceGrotesk = Space_Grotesk({
    variable: "--font-display-latin",
    subsets: ["latin"],
    weight: ["500", "600", "700"],
});

const architectsDaughter = Architects_Daughter({
    variable: "--font-hand-latin",
    subsets: ["latin"],
    weight: ["400"],
});

// Space Grotesk and Architects Daughter have no Cyrillic, so Russian headings use
// the closest match. Limited to Cyrillic characters: Latin text and digits keep
// the original fonts, and browsers only download these when a page needs them.
const displayCyrillic = localFont({
    src: "./fonts/onest-cyrillic.woff2",
    variable: "--font-display-cyrillic",
    weight: "500 700",
    preload: false,
    adjustFontFallback: false,
    declarations: [{ prop: "unicode-range", value: "U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116" }],
});

const handCyrillic = localFont({
    src: "./fonts/shantell-sans-cyrillic.woff2",
    variable: "--font-hand-cyrillic",
    weight: "300", // light, to match the thin strokes of Architects Daughter
    preload: false,
    adjustFontFallback: false,
    declarations: [
        { prop: "unicode-range", value: "U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116" },
        // Shantell Sans is wider; this matches the letter height and keeps headlines on two lines on phones.
        { prop: "size-adjust", value: "90%" },
    ],
});

const jetbrainsMono = JetBrains_Mono({
    variable: "--font-mono",
    subsets: ["latin"],
    weight: ["400", "500", "600", "700"],
});

export const viewport: Viewport = {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
};

export async function generateMetadata(): Promise<Metadata> {
    const t = await getTranslations("meta");
    return {
        title: t("title"),
        description: t("description"),
    };
}

export default async function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    const locale = await getLocale();
    const messages = await getMessages();

    return (
        <html lang={locale}>
        <body
            className={`${inter.variable} ${spaceGrotesk.variable} ${architectsDaughter.variable} ${displayCyrillic.variable} ${handCyrillic.variable} ${jetbrainsMono.variable} antialiased`}
        >
            <NextIntlClientProvider locale={locale} messages={messages}>
                <main className="min-h-screen bg-paper text-ink">
                    {children}
                </main>
            </NextIntlClientProvider>
        </body>
        </html>
    );
}
