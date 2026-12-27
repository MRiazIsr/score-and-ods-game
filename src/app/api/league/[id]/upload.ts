/** What the routes that take pictures of a league share. */
import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { getSession } from "@/app/actions/auth";

export const UPLOADS_PER_HOUR = 20;
export const HOUR_MS = 3_600_000;

export async function refuse(status: number, key: "notAllowed" | "failed" | "pictureSize" | "pictureType" | "tooManyPictures") {
    const t = await getTranslations("privateLeague.errors");
    return NextResponse.json({ error: t(key) }, { status });
}

/** Who asks, or null without a session that may change anything. */
export async function playerId(): Promise<string | null> {
    const session = await getSession();
    return session.isLoggedIn && !session.needsUsername ? session.user?.userId ?? null : null;
}

/** The body, or null as soon as it is over the limit: the announced size may be missing or wrong. */
export async function readBody(request: Request, limit: number): Promise<Buffer | null> {
    if (Number(request.headers.get("content-length")) > limit) return null;
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = request.body?.getReader();
    for (let part = await reader?.read(); part?.value; part = await reader?.read()) {
        size += part.value.length;
        if (size > limit) return null;
        chunks.push(part.value);
    }
    return Buffer.concat(chunks);
}
