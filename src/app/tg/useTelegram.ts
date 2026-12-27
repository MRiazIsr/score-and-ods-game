"use client";

import { useEffect, useState } from "react";
import { currentTheme, onThemeChange, type Theme } from "@/app/lib/theme";

/** The part of telegram-web-app.js that is used here. */
interface WebApp {
    initData: string;
    initDataUnsafe: { start_param?: string };
    colorScheme: Theme;
    ready(): void;
    expand(): void;
    /** "activated" comes since Bot API 8.0. */
    onEvent(event: "themeChanged" | "activated", callback: () => void): void;
    offEvent(event: "activated", callback: () => void): void;
    /** Since Bot API 6.2. */
    enableClosingConfirmation?(): void;
    disableClosingConfirmation?(): void;
    openTelegramLink(url: string): void;
    openLink(url: string): void;
    isVersionAtLeast(version: string): boolean;
    /** Since Bot API 6.1. A color is "#rrggbb" or a key of the theme. */
    setBackgroundColor(color: string): void;
    /** A "#rrggbb" since Bot API 6.9. */
    setHeaderColor(color: string): void;
}

declare global {
    interface Window { Telegram?: { WebApp?: WebApp } }
}

/** `initData` is empty outside Telegram. `code` is only the address of the league: the server decides everything. */
export interface Telegram { initData: string; code: string; tab: "games" | "table" }

const LOAD_LIMIT_MS = 10_000;

/** The other side of leagueLink. */
export function readStart(param: string): Pick<Telegram, "code" | "tab"> {
    return param.endsWith("_t") ? { code: param.slice(0, -2), tab: "table" } : { code: param, tab: "games" };
}

function startParam(app: WebApp): string {
    const query = new URLSearchParams(location.search);
    return app.initDataUnsafe.start_param ?? query.get("tgWebAppStartParam") ?? query.get("code") ?? "";
}

/** "failed": Telegram's script did not load in time. */
export function useTelegram(): Telegram | "loading" | "failed" {
    const [telegram, setTelegram] = useState<Telegram | "loading" | "failed">("loading");

    useEffect(() => {
        const deadline = Date.now() + LOAD_LIMIT_MS;
        let stopTheme: (() => void) | undefined;

        const timer = setInterval(() => {
            const app = window.Telegram?.WebApp;
            if (!app) {
                if (Date.now() < deadline) return;
                clearInterval(timer);
                return setTelegram("failed");
            }
            clearInterval(timer);
            app.ready();
            app.expand();
            if (app.initData) {
                const applyTheme = () => {
                    // A channel's own look is the same for everybody, see useLook.
                    const wanted = (document.documentElement.dataset.look as Theme | undefined) ?? app.colorScheme;
                    if (currentTheme() !== wanted) document.documentElement.dataset.theme = wanted;
                };
                applyTheme();
                app.onEvent("themeChanged", applyTheme);
                // The site's own script follows the system setting: Telegram's theme has to win.
                stopTheme = onThemeChange(applyTheme);
            }
            setTelegram({ initData: app.initData, ...readStart(startParam(app)) });
        }, 50);

        return () => {
            clearInterval(timer);
            stopTheme?.();
        };
    }, []);

    return telegram;
}
