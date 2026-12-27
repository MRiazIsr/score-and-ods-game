import { expect, test } from "bun:test";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { NextIntlClientProvider } from "next-intl";
import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import messages from "../../../../../../messages/en.json";
import { LookSettings } from "./LookSettings";

type Saved = ComponentProps<typeof LookSettings>["face"]["look"];

/** The names of the pressed schemes. */
const picked = (look: Saved) => {
    const face = { avatar: null, banner: null, look, promo: { picture: null, url: null } };
    const settings = createElement(LookSettings, { leagueId: "1", title: "Channel", username: null, face, canUpload: true });
    const html = renderToStaticMarkup(
        createElement(AppRouterContext.Provider, { value: {} as AppRouterInstance },
            createElement(NextIntlClientProvider, { locale: "en", messages, timeZone: "UTC" }, settings)),
    );
    return [...html.matchAll(/<button[^>]*aria-pressed="true".*?<\/button>/g)].map(([button]) => button.replace(/<[^>]*>/g, ""));
};

test("without a saved look the first scheme is picked", () => {
    expect(picked(null)).toEqual(["Ice"]);
});

test("a saved look stays picked, and own colors are no ready scheme", () => {
    expect(picked({ background: "#0b1d33", accent: "#e4002b", button: null, picture: null })).toEqual(["Night"]);
    expect(picked({ background: "#123456", accent: "#ffffff", button: null, picture: null })).toEqual([]);
});
