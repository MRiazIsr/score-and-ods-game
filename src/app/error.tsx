"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/app/client/components/ui/Button";
import { useFailure } from "@/app/client/lib/useFailure";

/** Also for every action whose caller does not catch its errors. */
export default function ErrorPage({ error }: { error: unknown }) {
    const t = useTranslations("errorPage");
    const failure = useFailure();
    return (
        <main
            role="alert"
            className="flex flex-col items-center justify-center text-center"
            style={{ minHeight: "calc(100vh - 64px)", padding: "32px 20px" }}
        >
            <h1 className="font-display" style={{ fontSize: 28, fontWeight: 800 }}>{t("heading")}</h1>
            <p style={{ fontSize: 15, lineHeight: 1.5, color: "var(--ink2)", marginTop: 8 }}>{failure(error, t("text"))}</p>
            <Button size="lg" className="mt-6" onClick={() => window.location.reload()}>{t("reload")}</Button>
        </main>
    );
}
