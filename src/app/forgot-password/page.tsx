import { pageTitle } from "@/app/lib/pageTitle";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { isMailConfigured } from "@/app/server/services/mail";
import ForgotPasswordForm from "./ForgotPasswordForm";

export const generateMetadata = pageTitle("meta.forgot", { robots: { index: false } });

export default async function ForgotPasswordPage() {
    await connection(); // the mail settings exist at runtime only
    if (!isMailConfigured()) notFound();
    return <ForgotPasswordForm />;
}
