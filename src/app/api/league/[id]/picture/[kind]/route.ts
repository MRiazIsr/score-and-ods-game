import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { logError } from "@/app/lib/errors";
import { isPictureKind, PICTURE_MAX_BYTES, type PictureKind } from "@/app/lib/leaguePictures";
import { consumeRateLimit } from "@/app/lib/rateLimit";
import { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";
import { toLeaguePicture } from "@/app/server/services/leaguePicture";
import { isPictureStorageConfigured, putPicture, removePicture } from "@/app/server/services/pictureStorage";
import { HOUR_MS, playerId, readBody, refuse, UPLOADS_PER_HOUR } from "../../upload";

// A route and not a server action: those take 1 MB at most, and the limit is one for all of them.

type Params = { params: Promise<{ id: string; kind: string }> };
interface Target {
    id: string;
    kind: PictureKind;
    userId: string;
}

async function targetOf(params: Params["params"]): Promise<Target | NextResponse> {
    const { id, kind } = await params;
    if (!z.guid().safeParse(id).success || !isPictureKind(kind)) return refuse(404, "notAllowed");
    const userId = await playerId();
    if (!userId) return refuse(401, "notAllowed");
    return { id, kind, userId };
}

/** Points the league to the new picture, or to none, and removes the file it had. */
async function setPicture({ id, kind, userId }: Target, key: string | null): Promise<NextResponse> {
    if (kind === "prize") return refuse(404, "notAllowed"); // it is kept with the prizes, see services/prizes.ts
    const result = await privateLeagueRepository.setPicture(id, userId, kind, key);
    if (!result) return refuse(403, "notAllowed");
    if (result.replaced) await removePicture(result.replaced);
    revalidatePath("/league/[id]", "page");
    revalidatePath("/league/[id]/telegram", "page");
    return NextResponse.json({});
}

/** The body is the file itself. */
export async function POST(request: Request, { params }: Params) {
    const target = await targetOf(params);
    if (target instanceof NextResponse) return target;
    if (!isPictureStorageConfigured()) return refuse(503, "failed");

    let key: string | null = null;
    try {
        if (!(await privateLeagueRepository.isOwner(target.id, target.userId))) return refuse(403, "notAllowed");
        if (!consumeRateLimit(`league-picture:${target.userId}`, UPLOADS_PER_HOUR, HOUR_MS).allowed) return refuse(429, "tooManyPictures");

        const file = await readBody(request, PICTURE_MAX_BYTES);
        if (!file) return refuse(413, "pictureSize");
        const picture = await toLeaguePicture(file, target.kind);
        if (!picture) return refuse(415, "pictureType");

        if (target.kind === "prize") {
            // shortcut: a picture whose prizes are never saved stays in the storage, clean up by the names when that becomes much
            return NextResponse.json({ key: await putPicture(picture, `${target.id}_`) });
        }
        key = await putPicture(picture);
        const response = await setPicture(target, key);
        if (!response.ok) await removePicture(key);
        return response;
    } catch (err) {
        logError("api/league/picture.POST", err, { userId: target.userId, leagueId: target.id });
        if (key) await removePicture(key);
        return refuse(500, "failed");
    }
}

export async function DELETE(_request: Request, { params }: Params) {
    const target = await targetOf(params);
    if (target instanceof NextResponse) return target;
    try {
        return await setPicture(target, null);
    } catch (err) {
        logError("api/league/picture.DELETE", err, { userId: target.userId, leagueId: target.id });
        return refuse(500, "failed");
    }
}
