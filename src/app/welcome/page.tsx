import { pageTitle } from "@/app/lib/pageTitle";
import { redirect } from "next/navigation";
import { getSession } from "@/app/actions/auth";
import { safeNextPath, withNext } from "@/app/lib/auth/nextPath";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import WelcomeForm from "./WelcomeForm";

export const generateMetadata = pageTitle("meta.welcome");

export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
    const { next: raw } = await searchParams;
    const next = safeNextPath(typeof raw === "string" ? raw : null);

    const session = await getSession();
    if (!session.isLoggedIn) redirect(withNext("/login", next));
    if (!session.needsUsername) redirect(next);

    const suggestion = await userRepository.suggestUsername(session.user.email?.split("@")[0] ?? "");
    return <WelcomeForm suggestion={suggestion} currentUsername={session.user.userName} />;
}
