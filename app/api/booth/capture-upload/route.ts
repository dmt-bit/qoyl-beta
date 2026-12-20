import { NextResponse } from "next/server";
import { mediaRetentionDays } from "@/lib/booth/config";
import { bad, idempotent, loadActiveSession, readJson, requireKiosk } from "@/lib/booth/server";
import { getBoothStore } from "@/lib/booth/store";
import type { MediaKind } from "@/lib/booth/types";

// Uploads one captured frame or the composed strip to the private bucket.
// (The brief's separate /compose step happens on the kiosk canvas; the
// finished strip arrives here with kind "strip".)
//
// Body: { sessionId, kind: "raw_frame" | "strip", dataUrl: "data:image/jpeg;base64,..." }

export const maxDuration = 30;

const MAX_BYTES = 8 * 1024 * 1024;

export async function POST(req: Request) {
  const gate = requireKiosk();
  if (gate instanceof NextResponse) return gate;
  const body = await readJson<{ sessionId?: string; kind?: MediaKind; dataUrl?: string }>(req);
  const session = await loadActiveSession(body?.sessionId, gate.kioskId);
  if (!session) return bad("session_not_found", 404);
  if (body?.kind !== "raw_frame" && body?.kind !== "strip") return bad("invalid_kind");

  const store = getBoothStore();
  const consent = await store.getConsent(session.id);
  if (!consent?.a1) return bad("no_photo_consent", 403);
  if (session.mode === "PAID" && (await store.getPayment(session.id))?.status !== "succeeded")
    return bad("not_paid", 402);

  const m = (body.dataUrl ?? "").match(/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return bad("invalid_image");
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length === 0 || bytes.length > MAX_BYTES) return bad("image_too_large", 413);

  return idempotent(req, `media:${session.id}`, async () => {
    const deleteAfter = new Date(Date.now() + mediaRetentionDays() * 86400_000).toISOString();
    const row = await store.putMedia(session.id, body.kind!, bytes, m[1], deleteAfter);
    await store.updateSession(session.id, { status: body.kind === "strip" ? "composed" : "captured" });
    return { body: { mediaId: row.id } };
  });
}
