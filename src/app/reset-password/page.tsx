import type { Metadata } from "next";
import { PasswordResetService } from "@/app/server/services/auth/PasswordResetService";
import ResetPasswordForm from "./ResetPasswordForm";

export const metadata: Metadata = { robots: { index: false }, referrer: "no-referrer" };

/** Rendering only looks at the token: mail scanners open links, and that must not use them up. */
export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
    const { token } = await searchParams;
    const usable = typeof token === "string" && (await new PasswordResetService().isUsable(token));
    return <ResetPasswordForm token={usable ? token : null} />;
}
