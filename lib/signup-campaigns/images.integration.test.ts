import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { processCampaignImage, saveCampaignImage } from "./images";
import { campaignImagesCollection, getCampaignImage } from "./queries";
import { setupTestMongo } from "./test/mongo";

const db = setupTestMongo();
const alice = { id: "u1", email: "alice@example.com" };

const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 200, g: 30, b: 60 } } });

describe("saveCampaignImage", () => {
  it("stores an image once by its hash and reads it back", async () => {
    const image = await processCampaignImage(await solid(50, 50).png().toBuffer());
    expect(await saveCampaignImage(db(), image, alice)).toBe(image.id);
    expect(await saveCampaignImage(db(), image, { id: "u2", email: "bob@example.com" })).toBe(
      image.id,
    );

    expect(await campaignImagesCollection(db()).countDocuments()).toBe(1);
    const stored = await campaignImagesCollection(db()).findOne({ _id: image.id });
    expect(stored).toMatchObject({
      mimeType: "image/png",
      width: 50,
      height: 50,
      byteLength: image.data.byteLength,
      createdBy: alice,
    });

    const read = await getCampaignImage(db(), image.id);
    expect(read?.mimeType).toBe("image/png");
    expect(read?.data.equals(image.data)).toBe(true);
  });

  it("returns null for unknown or malformed IDs", async () => {
    expect(await getCampaignImage(db(), "f".repeat(64))).toBeNull();
    expect(await getCampaignImage(db(), "../etc/passwd")).toBeNull();
  });
});
