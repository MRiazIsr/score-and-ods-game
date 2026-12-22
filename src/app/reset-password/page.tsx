import { AuthService } from "@/app/server/services/auth/AuthService";
import { ResetPasswordForm } from "./ResetPasswordForm";

/** Opening the link changes nothing: mail scanners follow links too. */
export default async function ResetPasswordPage({
    searchParams,
}: {
    searchParams: Promise<{ token?: string | string[] }>;
}) {
    const { token } = await searchParams;
    const user = typeof token === "string" ? await new AuthService().findResetUser(token) : null;
    return <ResetPasswordForm token={user ? (token as string) : null} userName={user?.username ?? ""} />;
}
