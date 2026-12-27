import { useEffect } from "react";
import { lookColors } from "@/app/lib/look";
import type { Face } from "./picks";

/** Puts the channel's own look on the whole mini app, Telegram's bar included. Nothing to do without one. */
export function useLook(look: NonNullable<Face>["look"] | undefined) {
    const { background, accent, button } = look ?? {};

    useEffect(() => {
        if (!background || !accent) return;
        const root = document.documentElement;
        const app = window.Telegram?.WebApp;
        const paint = (color: string) => {
            if (app?.isVersionAtLeast("6.1")) app.setBackgroundColor(color);
            if (app?.isVersionAtLeast("6.9")) app.setHeaderColor(color);
        };
        const { mode, tokens } = lookColors({ background, accent, button });

        root.dataset.look = mode; // first: whoever watches the theme reads it
        root.dataset.theme = mode;
        for (const [name, value] of Object.entries(tokens)) root.style.setProperty(name, value);
        paint(tokens["--backdrop"]);

        return () => {
            delete root.dataset.look;
            for (const name of Object.keys(tokens)) root.style.removeProperty(name);
            paint("bg_color");
            if (app) root.dataset.theme = app.colorScheme;
        };
    }, [background, accent, button]);
}
