import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// Telegram Web opens the mini app in a frame. To be confirmed with a real bot.
const TELEGRAM_WEB = "https://web.telegram.org https://webk.telegram.org https://weba.telegram.org";

const nextConfig: NextConfig = {
    output: "standalone",
    poweredByHeader: false,
    // Without these `next dev` writes an AGENTS.md into the repository.
    agentRules: false,
    experimental: { agentUpgrade: false },
    // Read from disk by the link preview pictures (src/app/og).
    outputFileTracingIncludes: { "/og/*": ["./src/app/fonts/og/*"] },
    serverExternalPackages: ["@prisma/client", "argon2"],
    images: {
        remotePatterns: [new URL("https://crests.football-data.org/**")],
    },
    // Sessions and OAuth state live in host-only cookies, so everything has to run on one host.
    async redirects() {
        return [
            {
                source: "/:path*",
                has: [{ type: "host", value: "www.pickthescore.app" }],
                destination: "https://pickthescore.app/:path*",
                permanent: true,
            },
            // Where the tournaments were at first. Not permanent: a rolled back version has the old pages.
            { source: "/competition/2021", destination: "/competition/PL", permanent: false },
            { source: "/competition/2001", destination: "/competition/CL", permanent: false },
            { source: "/nhl", destination: "/competition/NHL", permanent: false },
            { source: "/nhl/:page(bets|scoreboard)", destination: "/competition/NHL/:page", permanent: false },
            { source: "/channels", destination: "/leagues", permanent: false },
            { source: "/channels/:id", destination: "/league/:id/telegram", permanent: true }, // where the settings were at first
        ];
    },
    async headers() {
        return [
            {
                source: "/:path*",
                headers: [
                    { key: "X-Content-Type-Options", value: "nosniff" },
                    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
                ],
            },
            {
                // The widget names its websites itself, see src/proxy.ts.
                source: "/((?!tg$|widget/).*)",
                headers: [{ key: "X-Frame-Options", value: "DENY" }],
            },
            {
                source: "/widget.js",
                headers: [{ key: "Cache-Control", value: "public, max-age=3600" }],
            },
            {
                source: "/tg",
                headers: [{ key: "Content-Security-Policy", value: `frame-ancestors ${TELEGRAM_WEB}` }],
            },
        ];
    },
};

export default withNextIntl(nextConfig);
