import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { CampaignImageError, detectCampaignImageType, processCampaignImage } from "./images";

const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 200, g: 30, b: 60 } } });
const noise = (width: number, height: number) =>
  sharp(
    Buffer.from(Array.from({ length: width * height * 3 }, () => Math.floor(Math.random() * 256))),
    {
      raw: { width, height, channels: 3 },
    },
  );

const expectImageError = async (promise: Promise<unknown>, code: string) => {
  await expect(promise).rejects.toBeInstanceOf(CampaignImageError);
  await expect(promise).rejects.toMatchObject({ code });
};

describe("detectCampaignImageType", () => {
  it("reads PNG, JPEG and WebP signatures", async () => {
    expect(detectCampaignImageType(await solid(4, 4).png().toBuffer())).toBe("image/png");
    expect(detectCampaignImageType(await solid(4, 4).jpeg().toBuffer())).toBe("image/jpeg");
    expect(detectCampaignImageType(await solid(4, 4).webp().toBuffer())).toBe("image/webp");
    expect(detectCampaignImageType(await solid(4, 4).gif().toBuffer())).toBeUndefined();
    expect(
      detectCampaignImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')),
    ).toBeUndefined();
  });
});

describe("processCampaignImage", () => {
  it("refuses an image under 300 px on its longest side", async () => {
    await expectImageError(
      processCampaignImage(await solid(299, 120).png().toBuffer()),
      "too-small",
    );
    await expect(
      processCampaignImage(await solid(300, 60).png().toBuffer()),
    ).resolves.toMatchObject({ width: 300, height: 60 });
  });

  it("resizes to 1200 px, keeps the format and hashes the result", async () => {
    const image = await processCampaignImage(await solid(2400, 1200).png().toBuffer());
    expect(image).toMatchObject({ mimeType: "image/png", width: 1200, height: 600 });
    expect(image.id).toBe(createHash("sha256").update(image.data).digest("hex"));
    expect(detectCampaignImageType(image.data)).toBe("image/png");
  });

  it("does not enlarge small images and strips metadata", async () => {
    const input = await solid(300, 200)
      .withExif({ IFD0: { Copyright: "secret-location" } })
      .jpeg()
      .toBuffer();
    expect(input.includes("secret-location")).toBe(true);
    const image = await processCampaignImage(input);
    expect(image).toMatchObject({ mimeType: "image/jpeg", width: 300, height: 200 });
    expect(image.data.includes("secret-location")).toBe(false);
  });

  it("re-encodes WebP as WebP", async () => {
    const image = await processCampaignImage(await solid(400, 300).webp().toBuffer());
    expect(image.mimeType).toBe("image/webp");
    expect(detectCampaignImageType(image.data)).toBe("image/webp");
  });

  it("rejects other types by content, whatever they claim to be", async () => {
    await expectImageError(
      processCampaignImage(await solid(10, 10).gif().toBuffer()),
      "unsupported-type",
    );
    await expectImageError(processCampaignImage(Buffer.from("<svg/>")), "unsupported-type");
  });

  it("rejects a broken file with a valid signature", async () => {
    const png = await solid(100, 100).png().toBuffer();
    await expectImageError(processCampaignImage(png.subarray(0, 40)), "invalid-image");
  });

  it("rejects uploads over 5 MB and results over 300 KB", async () => {
    const huge = Buffer.concat([
      await solid(10, 10).png().toBuffer(),
      Buffer.alloc(5 * 1024 * 1024),
    ]);
    await expectImageError(processCampaignImage(huge), "too-large");
    await expectImageError(
      processCampaignImage(await noise(1200, 1200).png().toBuffer()),
      "too-large",
    );
  });
});
