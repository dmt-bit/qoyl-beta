import { NextResponse } from "next/server";
import { boothPublicConfig, mediaRetentionDays } from "@/lib/booth/config";
import { bad, idempotent, loadActiveSession, readJson, requireKiosk } from "@/lib/booth/server";
import { getBoothStore } from "@/lib/booth/store";
import { FAL_COST_PER_IMAGE_USD, getFrameTryOnProvider, hairPrompt } from "@/lib/booth/tryon";

// One shot in, the same shot in the chosen hairstyle out (a few seconds).
// Saves the original and the styled photo to the private bucket. A retake
// sends the same frameIndex, which replaces that shot's photos.
// If styling fails, the original comes back with styled: false so the
// kiosk can offer "try again" without losing the shot.
//
// Body: { sessionId, frameIndex, dataUrl }

export const maxDuration = 60;

const MAX_BYTES = 8 * 1024 * 1024;
// Cost guard: styling calls per session on this server instance.
const calls = new Map<string, number>();

export async function POST(req: Request) {
  const gate = requireKiosk();
  if (gate instanceof NextResponse) return gate;
  const body = await readJson<{ sessionId?: string; frameIndex?: number; dataUrl?: string }>(req);
  const session = await loadActiveSession(body?.sessionId, gate.kioskId);
  if (!session) return bad("session_not_found", 404);
  const cfg = boothPublicConfig();
  const frameIndex = Number(body?.frameIndex);
  if (!Number.isInteger(frameIndex) || frameIndex < 0 || frameIndex >= cfg.shotsPerStrip) return bad("invalid_frame");

  const store = getBoothStore();
  const consent = await store.getConsent(session.id);
  if (!consent?.a1) return bad("no_photo_consent", 403);
  if (session.mode === "PAID" && (await store.getPayment(session.id))?.status !== "succeeded") return bad("not_paid", 402);
  if (!session.chosenStyleId) return bad("no_style");

  const m = (body?.dataUrl ?? "").match(/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return bad("invalid_image");
  const bytes = Buffer.from(m[2], "base64");
  if (!bytes.length || bytes.length > MAX_BYTES) return bad("image_too_large", 413);

  return idempotent(req, `tryon:${session.id}`, async () => {
    const used = calls.get(session.id) ?? 0;
    const limit = cfg.shotsPerStrip * (2 + cfg.retakesPerShot);
    const deleteAfter = new Date(Date.now() + mediaRetentionDays() * 86400_000).toISOString();

    await store.deleteFrame(session.id, frameIndex); // retake replaces the shot
    await store.putMedia(session.id, "raw_frame", bytes, m[1], deleteAfter, { frameIndex });

    const provider = getFrameTryOnProvider();
    if (provider.name === "reference" || used >= limit) {
      return { body: { dataUrl: body!.dataUrl, styled: false, reason: used >= limit ? "limit" : "off" } };
    }
    calls.set(session.id, used + 1);

    const style = (await store.listStyles()).find((s) => s.id === session.chosenStyleId);
    const prompt = hairPrompt({ name: session.chosenStyleName ?? style?.name ?? "natural", description: style?.description });
    try {
      const r = await provider.stylize(body!.dataUrl!, prompt);
      const sm = r.dataUrl.match(/^data:(image\/[a-z]+);base64,(.+)$/);
      if (!sm) throw new Error("bad styled image");
      await store.putMedia(session.id, "generated_frame", Buffer.from(sm[2], "base64"), sm[1] === "image/png" ? "image/png" : "image/jpeg", deleteAfter, {
        frameIndex,
        provider: r.provider,
        generationMs: r.ms,
      });
      // Telemetry: no email, no image, no session id.
      console.info(JSON.stringify({ event: "booth_tryon", provider: r.provider, ok: true, ms: r.ms, costUsd: r.provider.startsWith("fal") ? FAL_COST_PER_IMAGE_USD : 0 }));
      return { body: { dataUrl: r.dataUrl, styled: true } };
    } catch (e) {
      console.info(JSON.stringify({ event: "booth_tryon", provider: provider.name, ok: false, error: String((e as Error).message).slice(0, 60) }));
      // Not cached by idempotent(): "try again" re-runs it.
      return { body: { dataUrl: body!.dataUrl, styled: false, reason: "failed" }, status: 502 };
    }
  });
}
