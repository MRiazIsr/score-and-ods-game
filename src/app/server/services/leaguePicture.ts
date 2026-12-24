import sharp from "sharp";
import { PICTURE_SIZES, type PictureKind } from "@/app/lib/leaguePictures";

/** More than any phone camera; stops a small file that unpacks into gigabytes. */
const MAX_PIXELS = 50_000_000;

sharp.concurrency(1); // the container has one CPU and little memory

/** The type by content, not by name. Nothing else reaches the decoder, SVG above all. */
function isKnownType(input: Buffer): boolean {
    return (
        input.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) || // JPG
        input.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) || // PNG
        (input.toString("latin1", 0, 4) === "RIFF" && input.toString("latin1", 8, 12) === "WEBP")
    );
}

/** A new WebP cut around the center, upright and without hidden data such as the place. Null when the file is not a usable picture. */
export async function toLeaguePicture(input: Buffer, kind: PictureKind): Promise<Buffer | null> {
    if (!isKnownType(input)) return null;
    try {
        return await sharp(input, { limitInputPixels: MAX_PIXELS })
            .autoOrient()
            .resize({ ...PICTURE_SIZES[kind], fit: "cover" })
            .webp({ quality: 82 })
            .toBuffer();
    } catch {
        return null; // broken or too large
    }
}
