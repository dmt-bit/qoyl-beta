// Server-side hair try-on through fal.ai (fal-ai/image-editing/hair-change).
// Takes raw image bytes and returns the edited image bytes, so the booth can
// keep every photo in its own private storage instead of fal's CDN links.
// The website's own route (app/api/style-match/tryon) keeps its separate flow.

export type TryOnResult =
  | { ok: true; bytes: Buffer; contentType: string }
  // status 4xx from fal usually means no usable face; the booth then asks for a solo photo.
  | { ok: false; status: number; reason: string };

async function uploadToFal(bytes: Buffer, contentType: string, falKey: string): Promise<string> {
  const init = await fetch("https://rest.fal.ai/storage/upload/initiate?storage_type=fal-cdn-v3", {
    method: "POST",
    headers: { Authorization: `Key ${falKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ content_type: contentType, file_name: "photo.jpg" }),
  });
  if (!init.ok) throw new Error(`fal storage initiate failed ${init.status}`);
  const { file_url, upload_url } = (await init.json()) as { file_url: string; upload_url: string };
  const put = await fetch(upload_url, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: new Uint8Array(bytes),
  });
  if (!put.ok) throw new Error(`fal storage PUT failed ${put.status}`);
  return file_url;
}

/** How strongly the model edits. Lower guidance changes less of the photo. */
export const TRYON_DEFAULTS = { guidance_scale: 3.5, num_inference_steps: 30 };

export async function runHairChange(input: {
  bytes: Buffer;
  contentType: string;
  prompt: string;
  guidance_scale?: number;
  num_inference_steps?: number;
}): Promise<TryOnResult> {
  const falKey = process.env.FAL_KEY;
  if (!falKey) return { ok: false, status: 503, reason: "FAL_KEY is not set" };

  let imageUrl: string;
  try {
    imageUrl = await uploadToFal(input.bytes, input.contentType, falKey);
  } catch (err) {
    return { ok: false, status: 502, reason: err instanceof Error ? err.message : "upload failed" };
  }

  const res = await fetch("https://fal.run/fal-ai/image-editing/hair-change", {
    method: "POST",
    headers: { Authorization: `Key ${falKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      image_url: imageUrl,
      prompt: input.prompt,
      num_inference_steps: input.num_inference_steps ?? TRYON_DEFAULTS.num_inference_steps,
      guidance_scale: input.guidance_scale ?? TRYON_DEFAULTS.guidance_scale,
      output_format: "jpeg",
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    return { ok: false, status: res.status, reason: text.slice(0, 200) };
  }
  const json = await res.json();
  const outUrl: string | null =
    json?.images?.[0]?.url ?? json?.image?.url ?? json?.output?.image?.url ?? null;
  if (!outUrl) return { ok: false, status: 502, reason: "no image in response" };

  const img = await fetch(outUrl);
  if (!img.ok) return { ok: false, status: 502, reason: `result download failed ${img.status}` };
  return {
    ok: true,
    bytes: Buffer.from(await img.arrayBuffer()),
    contentType: img.headers.get("content-type") ?? "image/jpeg",
  };
}
