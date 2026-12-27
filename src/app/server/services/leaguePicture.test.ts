import { expect, test } from "bun:test";
import sharp from "sharp";
import { toLeaguePicture } from "./leaguePicture";

const solid = (width: number, height: number, background = "#cc0000") => sharp({ create: { width, height, channels: 3, background } });

test("makes a WebP of the right size out of JPG, PNG and WebP", async () => {
    for (const input of [await solid(900, 600).jpeg().toBuffer(), await solid(50, 80).png().toBuffer(), await solid(3000, 500).webp().toBuffer()]) {
        const avatar = await sharp((await toLeaguePicture(input, "avatar"))!).metadata();
        expect([avatar.format, avatar.width, avatar.height]).toEqual(["webp", 256, 256]);
        const banner = await sharp((await toLeaguePicture(input, "banner"))!).metadata();
        expect([banner.format, banner.width, banner.height]).toEqual(["webp", 1600, 400]);
    }
});

test("an advertisement and a prize are made smaller, not cut", async () => {
    const promo = await sharp((await toLeaguePicture(await solid(2400, 1200).png().toBuffer(), "promo"))!).metadata();
    expect([promo.width, promo.height]).toEqual([800, 400]);
    const prize = await sharp((await toLeaguePicture(await solid(2400, 1200).png().toBuffer(), "prize"))!).metadata();
    expect([prize.width, prize.height]).toEqual([800, 400]);
});

test("a phone photo is turned the right way and loses its hidden data", async () => {
    // Red on the left, blue on the right, and a note "turn me by 90 degrees": upright, red is on top.
    const photo = await solid(400, 400)
        .composite([{ input: await solid(200, 400, "#0000cc").png().toBuffer(), left: 200, top: 0 }])
        .withExif({ IFD0: { Copyright: "secret" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "55/1 45/1 0/1" } })
        .withMetadata({ orientation: 6 })
        .jpeg()
        .toBuffer();
    expect((await sharp(photo).metadata()).exif).toBeDefined();
    const output = (await toLeaguePicture(photo, "avatar"))!;
    const { exif, orientation } = await sharp(output).metadata();
    expect([exif, orientation]).toEqual([undefined, undefined]);
    const at = async (top: number) => [...(await sharp(output).extract({ left: 128, top, width: 1, height: 1 }).removeAlpha().raw().toBuffer())];
    const [upper, lower] = [await at(20), await at(236)];
    expect(upper[0]).toBeGreaterThan(upper[2]);
    expect(lower[2]).toBeGreaterThan(lower[0]);
});

test("refuses everything else", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>');
    const gif = await solid(10, 10).gif().toBuffer();
    const cut = (await solid(900, 600).jpeg().toBuffer()).subarray(0, 300);
    const fakePng = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("not a picture")]);
    for (const input of [svg, gif, cut, fakePng, Buffer.from("hello"), Buffer.alloc(0)]) expect(await toLeaguePicture(input, "avatar")).toBeNull();
});

test("refuses a small file that unpacks into a huge picture", async () => {
    const bomb = await solid(9000, 9000).png({ compressionLevel: 9 }).toBuffer();
    expect(bomb.length).toBeLessThan(5 * 1024 * 1024);
    expect(await toLeaguePicture(bomb, "banner")).toBeNull();
});

test("refuses a picture within the pixel limit that still needs too much memory", async () => {
    const deep = await sharp({ create: { width: 6000, height: 6000, channels: 4, background: "#cc0000" } })
        .toColourspace("rgb16")
        .png({ progressive: true, compressionLevel: 9 })
        .toBuffer();
    expect((await sharp(deep).metadata()).depth).toBe("ushort"); // 36 megapixels x 8 bytes
    expect(await toLeaguePicture(deep, "avatar")).toBeNull();
});

test("a usual 48 megapixel photo is fine", async () => {
    expect(await toLeaguePicture(await solid(8064, 6048).jpeg().toBuffer(), "banner")).not.toBeNull();
});

test("works on one picture at a time", async () => {
    const input = await solid(4000, 3000).jpeg({ progressive: true }).toBuffer();
    let most = 0;
    const watch = setInterval(() => (most = Math.max(most, sharp.counters().process)), 1);
    const outputs = await Promise.all(Array.from({ length: 5 }, () => toLeaguePicture(input, "avatar")));
    clearInterval(watch);
    expect(outputs.every(Boolean)).toBe(true);
    expect(most).toBe(1);
});
