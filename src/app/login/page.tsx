import { getSession } from "@/app/actions/auth";
import LoginForm from "@/app/login/LoginForm";
import {IronSession} from "iron-session";
import {SessionData} from "@/app/lib/auth/types";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import {redirect} from "next/navigation";
import { matchPreviewMetadata } from "@/app/server/services/matchShare";
import { safeNextPath } from "@/app/lib/auth/nextPath";
import { isMailConfigured } from "@/app/server/services/mail";

type LoginParams = { searchParams: Promise<{ next?: string | string[] }> };

/**
 * A messenger that opens a link to a match is not signed in, so it ends up here:
 * the preview is made from the page it was sent from.
 */
export async function generateMetadata({ searchParams }: LoginParams): Promise<Metadata> {
    const { next } = await searchParams;
    const id = typeof next === "string" ? /^\/match\/(\d+)(?:\?|$)/.exec(next)?.[1] : undefined;
    const title = (await getTranslations("meta"))("login");
    return { ...(id && (await matchPreviewMetadata(Number(id)))), title };
}

/**
 * OAuth failures come back as an `?error=<reason>` query param. LoginForm reads it with
 * useSearchParams and renders the notice inside AuthShell (see its OAUTH_ERROR_KEYS map),
 * so this page deliberately does not read it — doing so here would put a second,
 * differently-placed banner above the form column.
 */
const LoginPage = async ({ searchParams }: LoginParams) => {
    const session: IronSession<SessionData> = await getSession();

    if (session.isLoggedIn) {
        const { next } = await searchParams;
        redirect(safeNextPath(typeof next === "string" ? next : null));
    }

    return ( <LoginForm canResetPassword={isMailConfigured()} /> );

};

export default LoginPage;
