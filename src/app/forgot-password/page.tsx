import type { Metadata } from "next";
import ForgotPasswordForm from "./ForgotPasswordForm";

export const metadata: Metadata = { robots: { index: false } };

export default function ForgotPasswordPage() {
    return <ForgotPasswordForm />;
}
