import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { logError } from "@/app/lib/errors";
import { PICTURE_MAX_BYTES } from "@/app/lib/leaguePictures";
import { consumeRateLimit } from "@/app/lib/rateLimit";
import { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";
import { toLeaguePicture } from "@/app/server/services/leaguePicture";
import { isPictureStorageConfigured, putPicture, removePicture } from "@/app/server/services/pictureStorage";
import { HOUR_MS, playerId, readBody, refuse, UPLOADS_PER_HOUR } from "../upload";

// The colors and pictures of the mini app go to the players together: one request, all of it or nothing.

type Params = { params: Promise<{ id: string }> };

const color = z.string().regex(/^#[0-9a-f]{6}$/i).toLowerCase();
const colors = z.object({ background: color, accent: color, button: color.optional() });

/** The form field of each picture that can come along. */
const PICTURES = [["picture", "background"], ["banner", "banner"]] as const;
const BODY_MAX_BYTES = PICTURES.length * PICTURE_MAX_BYTES + 64 * 1024;

async function ownerOf(params: Params["params"]): Promise<{ id: string; userId: string } | NextResponse> {
    const { id } = await params;
    if (!z.guid().safeParse(id).success) return refuse(404, "notAllowed");
    const userId = await playerId();
    return userId ? { id, userId } : refuse(401, "notAllowed");
}

async function done(replaced: string[]): Promise<NextResponse> {
    await Promise.all(replaced.map((key) => removePicture(key)));
    revalidatePath("/league/[id]", "page");
    revalidatePath("/league/[id]/telegram", "page");
    return NextResponse.json({});
}

export async function POST(request: Request, { params }: Params) {
    const owner = await ownerOf(params);
    if (owner instanceof NextResponse) return owner;
    const { id, userId } = owner;

    const stored: string[] = [];
    const undo = () => Promise.all(stored.map((key) => removePicture(key)));
    try {
        if (!(await privateLeagueRepository.isOwner(id, userId))) return refuse(403, "notAllowed");
        const body = await readBody(request, BODY_MAX_BYTES);
        if (!body) return refuse(413, "pictureSize");
        const form = await new Response(new Uint8Array(body), { headers: { "Content-Type": request.headers.get("content-type") ?? "" } })
            .formData()
            .catch(() => null);
        const look = colors.safeParse({
            background: form?.get("background"),
            accent: form?.get("accent"),
            button: form?.get("button") ?? undefined,
        });
        if (!form || !look.success) return refuse(400, "failed");

        const files = PICTURES.flatMap(([field, kind]) => {
            const file = form.get(field);
            return file instanceof Blob ? [{ file, kind }] : [];
        });
        if (files.length && !isPictureStorageConfigured()) return refuse(503, "failed");
        if (files.some(({ file }) => file.size > PICTURE_MAX_BYTES)) return refuse(413, "pictureSize");
        if (files.some(() => !consumeRateLimit(`league-picture:${userId}`, UPLOADS_PER_HOUR, HOUR_MS).allowed)) return refuse(429, "tooManyPictures");

        // All are checked and converted before the first one is stored.
        const converted = [];
        for (const { file, kind } of files) {
            const picture = await toLeaguePicture(Buffer.from(await file.arrayBuffer()), kind);
            if (!picture) return refuse(415, "pictureType");
            converted.push({ picture, kind });
        }
        const pictures: { background?: string | null; banner?: string } = form.get("removePicture") ? { background: null } : {};
        for (const { picture, kind } of converted) {
            const key = await putPicture(picture);
            stored.push(key);
            pictures[kind] = key;
        }

        const result = await privateLeagueRepository.setLook(id, userId, { ...look.data, button: look.data.button ?? null }, pictures);
        if (!result) {
            await undo();
            return refuse(403, "notAllowed");
        }
        return await done(result.replaced);
    } catch (err) {
        logError("api/league/look.POST", err, { userId, leagueId: id });
        await undo();
        return refuse(500, "failed");
    }
}

/** Back to the usual look. The banner and the avatar stay: the league uses them on the site. */
export async function DELETE(_request: Request, { params }: Params) {
    const owner = await ownerOf(params);
    if (owner instanceof NextResponse) return owner;
    try {
        const result = await privateLeagueRepository.setLook(owner.id, owner.userId, null);
        return result ? await done(result.replaced) : refuse(403, "notAllowed");
    } catch (err) {
        logError("api/league/look.DELETE", err, { userId: owner.userId, leagueId: owner.id });
        return refuse(500, "failed");
    }
}
