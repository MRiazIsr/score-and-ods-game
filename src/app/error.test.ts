import { expect, test } from "bun:test";
import { NextIntlClientProvider } from "next-intl";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import messages from "../../messages/ru.json";
import ErrorPage from "./error";

const page = (error: unknown) =>
    renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: "ru", messages }, createElement(ErrorPage, { error })));

test("only an action of an older version of the site says that the site has been updated", () => {
    expect(page(new UnrecognizedActionError("gone"))).toContain(messages.common.siteUpdated);
    expect(page(new Error("offline"))).toContain(messages.errorPage.text);
    expect(page(new Error("offline"))).not.toContain(messages.common.siteUpdated);
});
