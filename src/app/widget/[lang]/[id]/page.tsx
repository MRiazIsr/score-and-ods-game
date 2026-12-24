import { WidgetApp } from "./WidgetApp";

export default async function WidgetPage({ params }: { params: Promise<{ lang: string; id: string }> }) {
    const { lang, id } = await params;
    return <WidgetApp api={`/api/widget/${lang}/${id}`} />;
}
