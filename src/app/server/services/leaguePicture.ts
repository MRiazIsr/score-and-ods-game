import sharp from "sharp";
import { PICTURE_SIZES, type PictureKind } from "@/app/lib/leaguePictures";

// The container has 768 MB for everything, and some pictures are unpacked as a whole.
/** A usual 48 megapixel photo takes 146 MB. */
const MAX_UNPACKED_BYTES = 150_000_000;
sharp.concurrency(1);

/** The type by content, not by name. Nothing else reaches the decoder, SVG above all. */
function isKnownType(input: Buffer): boolean {
    return (
        input.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) || // JPG
        input.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) || // PNG
        (input.toString("latin1", 0, 4) === "RIFF" && input.toString("latin1", 8, 12) === "WEBP")
    );
}

async function convert(input: Buffer, kind: PictureKind): Promise<Buffer | null> {
    try {
        // Small defects are common in real photos and do no harm.
        const picture = sharp(input, { failOn: "error" });
        const { width, height, channels, depth } = await picture.metadata();
        const bytesPerSample = depth === "uchar" ? 1 : 2;
        if (width * height * channels * bytesPerSample > MAX_UNPACKED_BYTES) return null;
        return await picture
            .autoOrient()
            .resize({ ...PICTURE_SIZES[kind], fit: kind === "promo" || kind === "prize" ? "inside" : "cover" })
            .webp({ quality: 82 })
            .toBuffer();
    } catch {
        return null; // broken
    }
}

let last: Promise<unknown> = Promise.resolve();

/**
 * A new WebP cut around the center (an advertisement and a prize stay whole), upright and without hidden data such as the place. Null when the file is not a usable picture.
 * One picture at a time: a few large ones at once would use up the memory of the container.
 */
export function toLeaguePicture(input: Buffer, kind: PictureKind): Promise<Buffer | null> {
    if (!isKnownType(input)) return Promise.resolve(null);
    const result = last.then(() => convert(input, kind));
    last = result;
    return result;
}
