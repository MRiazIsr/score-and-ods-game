import { pageTitle } from "@/app/lib/pageTitle";
import SignUpForm from "./SignUpForm";

export const generateMetadata = pageTitle("meta.signup");

export default function SignUpPage() {
    return <SignUpForm />;
}
