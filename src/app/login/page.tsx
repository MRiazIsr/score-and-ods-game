import { getSession } from "@/app/actions/auth";
import LoginForm from "@/app/login/LoginForm";
import {IronSession} from "iron-session";
import {SessionData} from "@/app/lib/auth/types";
import {redirect} from "next/navigation";
import { safeNextPath } from "@/app/lib/auth/nextPath";
import { isMailConfigured } from "@/app/server/services/mail";

/**
 * OAuth failures come back as an `?error=<reason>` query param. LoginForm reads it with
 * useSearchParams and renders the notice inside AuthShell (see its OAUTH_ERROR_KEYS map),
 * so this page deliberately does not read it — doing so here would put a second,
 * differently-placed banner above the form column.
 */
const LoginPage = async ({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) => {
    const session: IronSession<SessionData> = await getSession();

    if (session.isLoggedIn) {
        const { next } = await searchParams;
        redirect(safeNextPath(typeof next === "string" ? next : null));
    }

    return ( <LoginForm canResetPassword={isMailConfigured()} /> );

};

export default LoginPage;
