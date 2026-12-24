import { logError } from "@/app/lib/errors";
import { readPicture } from "@/app/server/services/pictureStorage";

const KEY = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.webp$/;

/** Pictures of private leagues. Open to everyone who knows the name: the invite page is shown without a session. */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
    const { key } = await params;
    const nothing = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
    if (!KEY.test(key)) return nothing(404);
    try {
        const picture = await readPicture(key);
        if (!picture) return nothing(404);
        // A name never changes its content. A day and not longer, so that a removed picture goes away.
        return new Response(picture, { headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=86400" } });
    } catch (err) {
        logError("league-image", err, { key });
        return nothing(502);
    }
}
