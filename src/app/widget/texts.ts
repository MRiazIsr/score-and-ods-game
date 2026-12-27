import type { Locale } from "@/i18n/request";
import en from "../../../messages/en.json";
import telegram from "../../../messages/telegram.ru.json";
import widgetEn from "../../../messages/widget.en.json";
import widgetRu from "../../../messages/widget.ru.json";

interface Texts { [key: string]: string | Texts }

const over = (base: Texts, top: Texts): Texts =>
    Object.entries(top).reduce<Texts>((all, [key, value]) => {
        const old = all[key];
        return { ...all, [key]: typeof value === "object" && typeof old === "object" ? over(old, value) : value };
    }, base);

/** Russian is that of the mini app, with the differences on top: there it speaks of Telegram and the channel. */
export function widgetTexts(lang: Locale) {
    const { app, prizes } = lang === "ru" ? { app: over(telegram.app, widgetRu.app), prizes: telegram.prizes } : { app: widgetEn.app, prizes: en.prizes };
    // aria.loading is for the Spinner of the site, form for its Input
    return { app, prizes, aria: { loading: app.loading }, form: { validating: "" } };
}
