import Link from "next/link";
import { useTranslations } from "next-intl";
import { AppLogo } from "@/app/client/components/stadium/Logo";
import { HeroGallery } from "@/app/client/components/stadium/HeroGallery";
import { Chip } from "@/app/client/components/stadium/Chip";
import { LanguageSwitcher } from "@/app/client/components/ui/LanguageSwitcher";
import { ThemeToggle } from "@/app/client/components/ui/ThemeToggle";

export default function Landing() {
    const t = useTranslations();

    const scoringRows = [
        { pts: 3, label: t("landing.scoring.exact"), ex: t("landing.scoring.exactExample") },
        { pts: 2, label: t("landing.scoring.goalDiff"), ex: t("landing.scoring.goalDiffExample") },
        { pts: 1, label: t("landing.scoring.outcome"), ex: t("landing.scoring.outcomeExample") },
    ];

    return (
        <div className="min-h-screen bg-paper text-ink font-sans">
            {/* nav */}
            <nav
                className="flex items-center justify-between gap-2 border-b border-line px-4 py-[18px] sm:px-8"
            >
                <AppLogo />
                <div className="hidden md:flex gap-7 text-ink2" style={{ fontSize: 14, fontWeight: 500 }}>
                    <a href="#scoring" className="hover:text-ink">{t("nav.landing.scoring")}</a>
                    <a href="#soon" className="hover:text-ink">{t("nav.landing.comingSoon")}</a>
                </div>
                <div className="flex gap-2 items-center">
                    <LanguageSwitcher />
                    <Link
                        href="/login"
                        className="inline-flex items-center"
                        style={{
                            padding: "8px 10px",
                            whiteSpace: "nowrap",
                            background: "transparent",
                            border: "none",
                            fontSize: 14,
                            fontWeight: 600,
                            color: "var(--ink)",
                        }}
                    >
                        {t("auth.login.linkLogIn")}
                    </Link>
                    <Link
                        href="/signup"
                        className="hidden sm:inline-flex items-center rounded"
                        style={{
                            padding: "8px 16px",
                            background: "var(--red-fill)",
                            color: "var(--on-fill)",
                            fontSize: 14,
                            fontWeight: 600,
                        }}
                    >
                        {t("cta.predictNow")}
                    </Link>
                </div>
            </nav>

            <main>
            {/* hero */}
            <HeroGallery />

            {/* feature tiles */}
            <section id="leagues" className="mx-auto grid gap-4 px-4 pt-10 sm:px-8 md:grid-cols-2" style={{ maxWidth: 1080 }}>
                {/* 01 · Private leagues */}
                <div
                    className="relative overflow-hidden"
                    style={{
                        background: "var(--card)",
                        border: "1px solid var(--line)",
                        borderRadius: 12,
                        padding: "26px 26px 0",
                    }}
                >
                    <div
                        className="inline-flex items-center gap-2 uppercase"
                        style={{ fontSize: 12, fontWeight: 700, color: "var(--brand-ink)", letterSpacing: 0.6 }}
                    >
                        <span style={{ width: 18, height: 2, background: "var(--brand-ink)" }} /> {t("landing.feature1.label")}
                    </div>
                    <h2
                        className="font-display"
                        style={{ fontSize: 28, fontWeight: 700, letterSpacing: -0.6, marginTop: 10, lineHeight: 1.1 }}
                    >
                        {t("landing.feature1.heading")}
                    </h2>
                    <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5, marginTop: 8 }}>
                        {t("landing.feature1.description")}
                    </p>
                    <Link
                        href="/league/new"
                        className="inline-flex items-center"
                        style={{ minHeight: 44, marginTop: 8, fontSize: 14, fontWeight: 700, color: "var(--brand)" }}
                    >
                        {t("cta.createLeague")} →
                    </Link>

                    {/* preview card */}
                    <div
                        style={{
                            marginTop: 22,
                            background: "var(--paper)",
                            border: "1px solid var(--line)",
                            borderTopLeftRadius: 8,
                            borderTopRightRadius: 8,
                            padding: 16,
                            borderBottom: "none",
                        }}
                    >
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div
                                    className="flex items-center justify-center font-display"
                                    style={{
                                        width: 34,
                                        height: 34,
                                        borderRadius: 6,
                                        background: "var(--red-fill)",
                                        color: "var(--on-fill)",
                                        fontWeight: 800,
                                        fontSize: 14,
                                    }}
                                >
                                    ⚑
                                </div>
                                <div>
                                    <div className="font-display" style={{ fontSize: 14, fontWeight: 700 }}>
                                        {t("landing.preview.leagueName")}
                                    </div>
                                    <div className="text-ink2" style={{ fontSize: 12 }}>
                                        {t("landing.preview.leagueStats")}
                                    </div>
                                </div>
                            </div>
                            <span
                                className="uppercase"
                                style={{
                                    fontSize: 12,
                                    color: "var(--brand)",
                                    background: "var(--brand-soft)",
                                    padding: "4px 8px",
                                    borderRadius: 4,
                                    fontWeight: 700,
                                    letterSpacing: 0.3,
                                }}
                            >
                                {t("landing.preview.badge")}
                            </span>
                        </div>
                        <div
                            className="font-mono"
                            style={{
                                marginTop: 12,
                                fontSize: 12,
                                color: "var(--ink2)",
                                background: "var(--card)",
                                padding: "8px 10px",
                                borderRadius: 4,
                                border: "1px dashed var(--line)",
                            }}
                        >
                            pickthescore.app/j/k7m2pxq9ta
                        </div>
                    </div>
                </div>

                {/* 02 · Export anywhere */}
                <div
                    id="soon"
                    className="relative overflow-hidden"
                    style={{ background: "var(--dark-fill)", color: "var(--on-fill)", borderRadius: 12, padding: "26px 26px 0" }}
                >
                    <div
                        className="inline-flex items-center gap-2 uppercase"
                        style={{ fontSize: 12, fontWeight: 700, color: "var(--on-fill-red)", letterSpacing: 0.6 }}
                    >
                        <span style={{ width: 18, height: 2, background: "var(--on-fill-red)" }} /> {t("landing.feature2.label")}
                    </div>
                    <h2
                        className="font-display"
                        style={{ fontSize: 28, fontWeight: 700, letterSpacing: -0.6, marginTop: 10, lineHeight: 1.1 }}
                    >
                        {t("landing.feature2.heading")
                            .split("\n")
                            .map((line, i, arr) => (
                                <span key={i}>
                                    {i === arr.length - 1 ? (
                                        <span style={{ color: "var(--on-fill-red)" }}>{line}</span>
                                    ) : (
                                        <>
                                            {line}
                                            <br />
                                        </>
                                    )}
                                </span>
                            ))}
                    </h2>
                    <p style={{ fontSize: 14, color: "var(--on-fill-65)", lineHeight: 1.5, marginTop: 8 }}>
                        {t("landing.feature2.description")}
                    </p>

                    <div className="grid grid-cols-2 gap-2.5" style={{ marginTop: 22 }}>
                        {/* widget preview */}
                        <div style={{ background: "var(--card)", color: "var(--ink)", borderRadius: 8, padding: 12 }}>
                            <div className="uppercase text-ink2" style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.4 }}>
                                {t("landing.preview.widgetLabel")}
                            </div>
                            <div className="flex items-center gap-1.5" style={{ marginTop: 8 }}>
                                <span style={{ width: 18, height: 18, borderRadius: 9, background: "#3D195B" }} />
                                <span style={{ fontSize: 12, fontWeight: 600 }}>ARS</span>
                                <span className="text-ink2" style={{ fontSize: 12 }}>
                                    {t("common.vs")}
                                </span>
                                <span style={{ width: 18, height: 18, borderRadius: 9, background: "#DA020E" }} />
                                <span style={{ fontSize: 12, fontWeight: 600 }}>LIV</span>
                            </div>
                            <div className="flex gap-1" style={{ marginTop: 10 }}>
                                <span
                                    className="flex items-center justify-center font-display"
                                    style={{
                                        width: 24,
                                        height: 24,
                                        borderRadius: 4,
                                        border: "1.5px solid var(--brand-ink)",
                                        color: "var(--brand-ink)",
                                        fontSize: 14,
                                        fontWeight: 700,
                                    }}
                                >
                                    2
                                </span>
                                <span
                                    className="flex items-center justify-center font-display text-ink2"
                                    style={{
                                        width: 24,
                                        height: 24,
                                        borderRadius: 4,
                                        border: "1.5px solid var(--line)",
                                        fontSize: 14,
                                        fontWeight: 700,
                                    }}
                                >
                                    –
                                </span>
                            </div>
                            <div className="text-ink2" style={{ fontSize: 12, marginTop: 6 }}>
                                {t("landing.preview.predictions")}
                            </div>
                        </div>

                        {/* Telegram preview */}
                        <div style={{ background: "#17212B", borderRadius: 8, padding: 12 }}>
                            <div
                                className="uppercase"
                                style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", fontWeight: 700, letterSpacing: 0.4 }}
                            >
                                {t("landing.preview.telegramLabel")}
                            </div>
                            <div
                                style={{
                                    marginTop: 8,
                                    background: "rgba(255,255,255,0.06)",
                                    padding: "8px 10px",
                                    borderRadius: 6,
                                    fontSize: 12,
                                }}
                            >
                                <div style={{ color: "#6AB3F3", fontWeight: 600, fontSize: 12 }}>
                                    {t("landing.preview.botName")}
                                </div>
                                <div style={{ marginTop: 2 }}>{t("landing.preview.botMessage")}</div>
                            </div>
                            <div
                                style={{
                                    marginTop: 8,
                                    width: "100%",
                                    textAlign: "center",
                                    padding: "6px 8px",
                                    background: "#1D6FB0",
                                    color: "var(--on-fill)",
                                    border: "none",
                                    borderRadius: 6,
                                    fontSize: 12,
                                    fontWeight: 600,
                                }}
                            >
                                {t("cta.openPickTheScore")}
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <p className="text-center text-ink2 px-4" style={{ fontSize: 14, marginTop: 14 }}>
                {t("landing.soonNote")}
            </p>

            {/* soft CTA */}
            <section className="mx-auto text-center" style={{ maxWidth: 720, margin: "72px auto 0", padding: "0 16px" }}>
                <div className="uppercase text-ink2" style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.6 }}>
                    {t("landing.softCta")}
                </div>
                <h2 className="font-display" style={{ fontSize: 40, fontWeight: 800, letterSpacing: -1, marginTop: 8 }}>
                    {t("landing.softCtaHeading")}
                </h2>
                <p className="text-ink2" style={{ fontSize: 15, lineHeight: 1.5, marginTop: 10 }}>
                    {t("landing.softCtaDescription")}
                </p>
                <div className="flex flex-wrap gap-2.5 justify-center" style={{ marginTop: 24 }}>
                    <Link
                        href="/signup"
                        style={{
                            padding: "14px 24px",
                            background: "var(--red-fill)",
                            color: "var(--on-fill)",
                            borderRadius: 6,
                            fontSize: 14,
                            fontWeight: 700,
                            letterSpacing: 0.2,
                        }}
                    >
                        {t("cta.predictNowArrow")}
                    </Link>
                    <a
                        href="#scoring"
                        style={{
                            padding: "14px 24px",
                            background: "transparent",
                            color: "var(--ink)",
                            border: "1.5px solid var(--ink)",
                            borderRadius: 6,
                            fontSize: 14,
                            fontWeight: 700,
                        }}
                    >
                        {t("cta.scoringWorks")}
                    </a>
                </div>
            </section>

            {/* scoring card */}
            <section id="scoring" className="mx-auto" style={{ maxWidth: 780, margin: "32px auto 48px", padding: "0 16px" }}>
                <div
                    className="shadow-s1"
                    style={{
                        background: "var(--card)",
                        border: "1px solid var(--line)",
                        borderRadius: 10,
                        padding: 24,
                    }}
                >
                    <div className="flex justify-between items-center" style={{ marginBottom: 20 }}>
                        <div>
                            <h2 className="font-display" style={{ fontSize: 18, fontWeight: 700 }}>
                                {t("landing.scoring.heading")}
                            </h2>
                            <div className="text-ink2" style={{ fontSize: 13, marginTop: 2 }}>
                                {t("landing.scoring.subheading")}
                            </div>
                        </div>
                        <Chip tone="brand">{t("landing.scoring.maxPoints")}</Chip>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {scoringRows.map((r) => (
                            <div
                                key={r.pts}
                                style={{
                                    padding: 14,
                                    background: "var(--paper)",
                                    borderRadius: 6,
                                    border: "1px solid var(--line)",
                                }}
                            >
                                <div
                                    className="font-display"
                                    style={{ fontSize: 32, fontWeight: 700, color: "var(--brand)", lineHeight: 1 }}
                                >
                                    +{r.pts}
                                </div>
                                <div style={{ fontSize: 13, fontWeight: 600, marginTop: 8 }}>{r.label}</div>
                                <div className="font-mono text-ink2" style={{ fontSize: 12, marginTop: 3 }}>
                                    {r.ex}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            </main>

            {/* footer */}
            <footer className="border-t border-line text-ink2" style={{ padding: "24px 32px" }}>
                <div className="mx-auto flex items-center justify-between" style={{ maxWidth: 1080, fontSize: 12 }}>
                    <span>{t("footer.copyright")}</span>
                    <div className="flex items-center gap-2">
                        <span className="font-mono">{t("footer.domain")}</span>
                        <ThemeToggle />
                    </div>
                </div>
            </footer>
        </div>
    );
}
