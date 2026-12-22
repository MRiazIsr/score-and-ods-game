import { redirect } from "next/navigation";
import { getSession } from "@/app/actions/auth";
import { userRepository } from "@/app/server/db/repositories/userRepository";
import WelcomeForm from "./WelcomeForm";

export default async function WelcomePage() {
    const session = await getSession();
    if (!session.isLoggedIn) redirect("/login");
    if (!session.needsUsername) redirect("/dashboard");

    const suggestion = await userRepository.suggestUsername(session.user.email?.split("@")[0] ?? "");
    return <WelcomeForm suggestion={suggestion} currentUsername={session.user.userName} />;
}
