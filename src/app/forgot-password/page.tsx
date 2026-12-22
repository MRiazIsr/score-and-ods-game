import { notFound } from "next/navigation";
import { connection } from "next/server";
import { isMailConfigured } from "@/app/lib/mail";
import { ForgotPasswordForm } from "./ForgotPasswordForm";

export default async function ForgotPasswordPage() {
    await connection(); // the mail settings exist at runtime only
    if (!isMailConfigured()) notFound();
    return <ForgotPasswordForm />;
}
