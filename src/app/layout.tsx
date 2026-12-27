import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { publicOrigin } from "@/app/lib/oauth/url";
import { previewMetadata } from "@/app/server/services/matchShare";
import { THEME_SCRIPT } from "@/app/lib/theme";
import "./globals.css";

// All fonts are files in the repository: builds used to download them from Google Fonts
// and failed whenever its answer changed. The files are Google's own subsets; the parts with
// a unicode-range load only when a page has such characters (see the font stacks in globals.css).
const inter = localFont({
    src: "./fonts/inter-latin.woff2",
    variable: "--font-inter-latin",
    weight: "400 800",
});

const interLatinExt = localFont({
    src: "./fonts/inter-latin-ext.woff2",
    variable: "--font-inter-latin-ext",
    weight: "400 800",
    preload: false,
    adjustFontFallback: false,
    declarations: [{ prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF" }],
});

const interCyrillic = localFont({
    src: "./fonts/inter-cyrillic.woff2",
    variable: "--font-inter-cyrillic",
    weight: "400 800",
    preload: false,
    adjustFontFallback: false,
    declarations: [{ prop: "unicode-range", value: "U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116" }],
});

const spaceGrotesk = localFont({
    src: "./fonts/space-grotesk-latin.woff2",
    variable: "--font-display-latin",
    weight: "500 700",
});

const spaceGroteskLatinExt = localFont({
    src: "./fonts/space-grotesk-latin-ext.woff2",
    variable: "--font-display-latin-ext",
    weight: "500 700",
    preload: false,
    adjustFontFallback: false,
    declarations: [{ prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF" }],
});

const architectsDaughter = localFont({
    src: "./fonts/architects-daughter-latin.woff2",
    variable: "--font-hand-latin",
    weight: "400",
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

const jetbrainsMono = localFont({
    src: "./fonts/jetbrains-mono-latin.woff2",
    variable: "--font-mono",
    weight: "400 700",
});

export const viewport: Viewport = {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
};

export async function generateMetadata(): Promise<Metadata> {
    const t = await getTranslations("meta");
    const origin = publicOrigin();
    const title = t("title");
    const description = t("description");
    return {
        // Read at request time: the public address is not known during the build.
        metadataBase: origin ? new URL(origin) : undefined,
        title: { default: title, template: "%s · Pick The Score" },
        description,
        ...previewMetadata(title, description, "/og/default.png"),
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
        // the theme script sets an attribute on <html> before React starts
        <html lang={locale} suppressHydrationWarning>
        <head>
            <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        </head>
        <body
            className={`${inter.variable} ${interLatinExt.variable} ${interCyrillic.variable} ${spaceGrotesk.variable} ${spaceGroteskLatinExt.variable} ${architectsDaughter.variable} ${displayCyrillic.variable} ${handCyrillic.variable} ${jetbrainsMono.variable} antialiased`}
        >
            <NextIntlClientProvider locale={locale} messages={messages}>
                {/* no background of its own: <body> has it, and the mini app can lay a picture behind */}
                <div className="min-h-screen text-ink">
                    {children}
                </div>
            </NextIntlClientProvider>
        </body>
        </html>
    );
}
