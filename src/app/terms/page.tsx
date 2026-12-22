import { pageTitle } from "@/app/lib/pageTitle";
import { LegalPage } from "@/app/client/components/stadium/LegalPage";

export const generateMetadata = pageTitle("legal.terms.title");

export default function TermsPage() {
    return <LegalPage page="terms" />;
}
