import { pageTitle } from "@/app/lib/pageTitle";
import { LegalPage } from "@/app/client/components/stadium/LegalPage";

export const generateMetadata = pageTitle("legal.privacy.title");

export default function PrivacyPage() {
    return <LegalPage page="privacy" />;
}
