import { getSession } from "@/app/actions/auth";
import LoginForm from "@/app/login/LoginForm";
import {IronSession} from "iron-session";
import {SessionData} from "@/app/lib/auth/types";
import {redirect} from "next/navigation";
import { isMailConfigured } from "@/app/lib/mail";

/**
 * OAuth failures come back as an `?error=<reason>` query param. LoginForm reads it with
 * useSearchParams and renders the notice inside AuthShell (see its OAUTH_ERROR_KEYS map),
 * so this page deliberately does not read or forward searchParams — doing so here would
 * put a second, differently-placed banner above the form column.
 */
const LoginPage = async () => {
    const session: IronSession<SessionData> = await getSession();

    if (session.isLoggedIn) {
        redirect("/dashboard");
    }

    return ( <LoginForm canResetPassword={isMailConfigured()} /> );

};

export default LoginPage;
