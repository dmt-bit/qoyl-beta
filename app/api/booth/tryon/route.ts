import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { isBoothAuthorized } from "@/lib/booth/auth";
import { BOOTH_BUCKET, signedPhotoUrl } from "@/lib/booth/storage";
import { BOOTH_COLORS, BOOTH_LOOKS, boothTryOnPrompt } from "@/lib/boothLooks";
import { runHairChange } from "@/lib/falTryOn";
import { clientIp, rateLimitOk } from "@/lib/rateLimit";

// Runs one person's try-on. Body: { session_id, position }. Reads that
// person's photo from the private bucket, applies their look and color, saves
// the result privately and returns a short-lived link.
//
// tryon_status afterwards: "done", "needs_solo" (the model could not use the
// photo, so the kiosk asks that person for a solo photo and posts it to
// /api/booth/photo before calling this again), or "failed" (try again).

export const maxDuration = 45;

export async function POST(request: Request) {
  if (!isBoothAuthorized(request)) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  if (!(await rateLimitOk(`booth-tryon:${clientIp(request)}`, 240, 3600))) {
    return NextResponse.json({ error: "Too many try-ons. Try again shortly." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const sessionId: string | undefined = body?.session_id;
  const position = Number(body?.position);
  if (!sessionId || !Number.isInteger(position) || position < 1 || position > 4) {
    return NextResponse.json({ error: "session_id and position are required." }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const { data: guest } = await admin
    .from("booth_guests")
    .select("id, look_id, color_id, no_style, photo_path, photos_deleted_at")
    .eq("session_id", sessionId)
    .eq("position", position)
    .maybeSingle();
  if (!guest) return NextResponse.json({ error: "Person not found in this session." }, { status: 404 });
  if (guest.photos_deleted_at) return NextResponse.json({ error: "This session has expired." }, { status: 410 });
  if (guest.no_style) return NextResponse.json({ error: "This person chose no style." }, { status: 400 });
  if (!guest.photo_path) return NextResponse.json({ error: "Upload this person's photo first." }, { status: 409 });

  const look = BOOTH_LOOKS.find((l) => l.id === guest.look_id);
  if (!look) return NextResponse.json({ error: "Look not found." }, { status: 500 });
  const color = guest.color_id ? BOOTH_COLORS.find((c) => c.id === guest.color_id) ?? null : null;

  await admin.from("booth_guests").update({ tryon_status: "working" }).eq("id", guest.id);

  const { data: file, error: dlError } = await admin.storage.from(BOOTH_BUCKET).download(guest.photo_path);
  if (dlError || !file) {
    await admin.from("booth_guests").update({ tryon_status: "failed" }).eq("id", guest.id);
    return NextResponse.json({ error: "Could not read the photo." }, { status: 500 });
  }

  const result = await runHairChange({
    bytes: Buffer.from(await file.arrayBuffer()),
    contentType: "image/jpeg",
    prompt: boothTryOnPrompt(look, color),
  });

  if (!result.ok) {
    console.error("[booth/tryon] failed:", result.status, result.reason);
    const status = result.status >= 400 && result.status < 500 && result.status !== 429 ? "needs_solo" : "failed";
    await admin.from("booth_guests").update({ tryon_status: status }).eq("id", guest.id);
    return NextResponse.json({ ok: false, tryon_status: status });
  }

  const outPath = `${sessionId}/${position}-look.jpg`;
  const { error: upError } = await admin.storage
    .from(BOOTH_BUCKET)
    .upload(outPath, result.bytes, { contentType: result.contentType, upsert: true });
  if (upError) {
    console.error("[booth/tryon] save failed:", upError.message);
    await admin.from("booth_guests").update({ tryon_status: "failed" }).eq("id", guest.id);
    return NextResponse.json({ ok: false, tryon_status: "failed" });
  }

  await admin.from("booth_guests").update({ tryon_path: outPath, tryon_status: "done" }).eq("id", guest.id);
  return NextResponse.json({ ok: true, tryon_status: "done", tryon_url: await signedPhotoUrl(outPath) });
}
