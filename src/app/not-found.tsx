import { pageTitle } from "@/app/lib/pageTitle";
import { NotFoundMessage } from "@/app/client/components/stadium/NotFoundMessage";

export const generateMetadata = pageTitle("notFound.heading");

export default function NotFound() {
    return <main><NotFoundMessage homeHref="/" /></main>;
}
