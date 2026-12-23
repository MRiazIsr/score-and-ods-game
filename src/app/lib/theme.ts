/** The player's choice, kept in localStorage. Nothing is stored while it matches the system setting. */
export type Theme = "light" | "dark";

const KEY = "theme";
const DARK_SYSTEM = "(prefers-color-scheme: dark)";

/**
 * Runs in <head> before the first paint, so the page never flashes in the other theme.
 * Follows the system setting, also when it changes, unless the player has chosen.
 */
export const THEME_SCRIPT = `(function () {
    var system = matchMedia("${DARK_SYSTEM}");
    function apply() {
        var chosen = null;
        try { chosen = localStorage.getItem("${KEY}"); } catch (e) {}
        var dark = chosen ? chosen === "dark" : system.matches;
        document.documentElement.dataset.theme = dark ? "dark" : "light";
    }
    apply();
    system.addEventListener("change", apply);
    addEventListener("storage", apply);
})()`;

export const currentTheme = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

export function chooseTheme(theme: Theme): void {
    document.documentElement.dataset.theme = theme;
    const system: Theme = window.matchMedia(DARK_SYSTEM).matches ? "dark" : "light";
    try {
        if (theme === system) localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, theme);
    } catch {
        // Storage is blocked: the choice lasts until the page is reloaded.
    }
}

/** For useSyncExternalStore. */
export function onThemeChange(callback: () => void): () => void {
    const observer = new MutationObserver(callback);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
}
