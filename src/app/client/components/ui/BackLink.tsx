"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

/** To the page the player came from. From outside the site, or in an old browser, to the home page. */
export function BackLink() {
    const t = useTranslations("action");
    const router = useRouter();
    return (
        <Link
            href="/dashboard"
            className="eyebrow tap"
            onClick={(e) => {
                const { navigation } = window as { navigation?: { canGoBack: boolean } }; // knows only the pages of this site
                if (!navigation?.canGoBack || e.metaKey || e.ctrlKey || e.shiftKey) return;
                e.preventDefault();
                router.back();
            }}
        >
            {t("back")}
        </Link>
    );
}
