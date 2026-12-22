import { pageTitle } from "@/app/lib/pageTitle";
import { PasswordResetService } from "@/app/server/services/auth/PasswordResetService";
import ResetPasswordForm from "./ResetPasswordForm";

/**
 * "strict-origin" keeps the token out of the Referer header. "no-referrer" would also send
 * `Origin: null` with a form submitted before JavaScript has loaded, and Next.js answers that with a 500.
 */
export const generateMetadata = pageTitle("meta.reset", { robots: { index: false }, referrer: "strict-origin" });

/** Rendering only looks at the token: mail scanners open links, and that must not use them up. */
export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
    const { token } = await searchParams;
    const usable = typeof token === "string" && (await new PasswordResetService().isUsable(token));
    return <ResetPasswordForm token={usable ? token : null} />;
}
