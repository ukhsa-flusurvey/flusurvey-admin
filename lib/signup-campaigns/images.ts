import "server-only";

import { createHash } from "node:crypto";
import { Binary, type Db } from "mongodb";
import sharp, { type OutputInfo } from "sharp";
import {
  CAMPAIGN_IMAGE_MAX_UPLOAD_BYTES,
  CAMPAIGN_IMAGE_MIN_DIMENSION,
  type CampaignImageType,
  type ChangedBy,
} from "./schemas";
import { campaignImagesCollection } from "./queries";

export const CAMPAIGN_IMAGE_LIMITS = {
  maxUploadBytes: CAMPAIGN_IMAGE_MAX_UPLOAD_BYTES,
  /** Largest image stored after resizing and re-encoding. */
  maxStoredBytes: 300 * 1024,
  /** Longest side after resizing. */
  maxDimension: 1200,
  minDimension: CAMPAIGN_IMAGE_MIN_DIMENSION,
  /** Refuse to decode anything bigger (decompression bombs). */
  maxInputPixels: 40_000_000,
} as const;

export type CampaignImageErrorCode =
  | "unsupported-type"
  | "too-large"
  | "too-small"
  | "invalid-image";

export class CampaignImageError extends Error {
  constructor(
    public readonly code: CampaignImageErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CampaignImageError";
  }
}

/** PNG, JPEG or WebP by the file's first bytes, whatever its name or declared type says. */
export function detectCampaignImageType(bytes: Uint8Array): CampaignImageType | undefined {
  const starts = (sig: number[], offset = 0) => sig.every((b, i) => bytes[offset + i] === b);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return undefined;
}

export interface ProcessedCampaignImage {
  id: string;
  mimeType: CampaignImageType;
  width: number;
  height: number;
  data: Buffer;
}

/**
 * Checks an upload and re-encodes it in its own format: rotated upright, at most 1200 px on the
 * longest side, metadata stripped, first frame only. The ID is the sha256 of the result. Images
 * under 300 px on their longest side are refused.
 */
export async function processCampaignImage(upload: Uint8Array): Promise<ProcessedCampaignImage> {
  if (upload.byteLength > CAMPAIGN_IMAGE_LIMITS.maxUploadBytes) {
    throw new CampaignImageError("too-large", "The file is larger than 5 MB");
  }
  const mimeType = detectCampaignImageType(upload);
  if (!mimeType) throw new CampaignImageError("unsupported-type", "Use a PNG, JPEG or WebP image");

  let output: { data: Buffer; info: OutputInfo };
  try {
    const pipeline = sharp(upload, {
      limitInputPixels: CAMPAIGN_IMAGE_LIMITS.maxInputPixels,
      failOn: "error",
    })
      .rotate()
      .resize({
        width: CAMPAIGN_IMAGE_LIMITS.maxDimension,
        height: CAMPAIGN_IMAGE_LIMITS.maxDimension,
        fit: "inside",
        withoutEnlargement: true,
      });
    if (mimeType === "image/png") pipeline.png({ compressionLevel: 9, effort: 8 });
    else if (mimeType === "image/jpeg") pipeline.jpeg({ quality: 80, mozjpeg: true });
    else pipeline.webp({ quality: 80 });
    output = await pipeline.toBuffer({ resolveWithObject: true });
  } catch {
    throw new CampaignImageError("invalid-image", "The image could not be read");
  }

  // Resizing never enlarges, so the result's longest side is the upload's, up to 1200 px.
  if (Math.max(output.info.width, output.info.height) < CAMPAIGN_IMAGE_LIMITS.minDimension) {
    throw new CampaignImageError(
      "too-small",
      `The image is ${output.info.width} × ${output.info.height} px; use one at least ${CAMPAIGN_IMAGE_LIMITS.minDimension} px wide or tall`,
    );
  }
  if (output.data.byteLength > CAMPAIGN_IMAGE_LIMITS.maxStoredBytes) {
    throw new CampaignImageError(
      "too-large",
      "The image is still larger than 300 KB after resizing; use a simpler image or a JPEG",
    );
  }
  return {
    id: createHash("sha256").update(output.data).digest("hex"),
    mimeType,
    width: output.info.width,
    height: output.info.height,
    data: output.data,
  };
}

/** Stores a processed image once; saving the same bytes again keeps the first upload's record. */
export async function saveCampaignImage(
  db: Db,
  image: ProcessedCampaignImage,
  by: ChangedBy,
  now: Date = new Date(),
): Promise<string> {
  await campaignImagesCollection(db).updateOne(
    { _id: image.id },
    {
      $setOnInsert: {
        mimeType: image.mimeType,
        width: image.width,
        height: image.height,
        byteLength: image.data.byteLength,
        data: new Binary(image.data),
        createdAt: now,
        createdBy: by,
      },
    },
    { upsert: true },
  );
  return image.id;
}
