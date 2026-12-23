"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { chooseTheme, currentTheme, onThemeChange } from "@/app/lib/theme";

export function ThemeToggle() {
    const t = useTranslations("aria");
    const dark = useSyncExternalStore(onThemeChange, currentTheme, () => "light") === "dark";
    return (
        <button
            type="button"
            aria-pressed={dark}
            aria-label={t("darkTheme")}
            title={t("darkTheme")}
            onClick={() => chooseTheme(dark ? "light" : "dark")}
            className="flex h-11 w-11 flex-shrink-0 items-center justify-center text-ink2 hover:text-ink md:h-9 md:w-9"
        >
            {/* CSS picks the icon: the server does not know the theme */}
            <Moon size={18} aria-hidden className="theme-moon" />
            <Sun size={18} aria-hidden className="theme-sun" />
        </button>
    );
}
