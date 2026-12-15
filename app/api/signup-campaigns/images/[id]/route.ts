import { hasModuleAccess } from "@/lib/modules";
import { getCampaignsDb } from "@/lib/signup-campaigns/db";
import { getCampaignImage } from "@/lib/signup-campaigns/queries";

// Welcome box images for the admin's preview, for users of the signup campaigns module. An ID is
// the sha256 of the bytes, so a response never changes and the browser may keep it.

export async function GET(_request: Request, props: { params: Promise<{ id: string }> }) {
  if (!(await hasModuleAccess("signup-campaigns"))) {
    return new Response(null, { status: 403 });
  }
  const { id } = await props.params;
  let image: Awaited<ReturnType<typeof getCampaignImage>>;
  try {
    image = await getCampaignImage(await getCampaignsDb(), id);
  } catch (err) {
    console.error("Signup campaigns: can't read an image:", err);
    return new Response(null, { status: 503 });
  }
  if (!image) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(image.data), {
    headers: {
      "Content-Type": image.mimeType,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
