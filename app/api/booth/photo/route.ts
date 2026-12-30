import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { isBoothAuthorized } from "@/lib/booth/auth";
import { BOOTH_BUCKET } from "@/lib/booth/storage";
import { clientIp, rateLimitOk } from "@/lib/rateLimit";

// Stores one person's face photo (cut from the group shot, or a solo retake)
// in the private bucket. Body: { session_id, position, image_base64 } where
// image_base64 is a JPEG as base64 or a data URL. Photos are deleted 24 hours
// after the session starts.

export const maxDuration = 20;
const MAX_BYTES = 6 * 1024 * 1024;

export async function POST(request: Request) {
  if (!isBoothAuthorized(request)) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  if (!(await rateLimitOk(`booth-photo:${clientIp(request)}`, 300, 3600))) {
    return NextResponse.json({ error: "Too many photos. Try again shortly." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const sessionId: string | undefined = body?.session_id;
  const position = Number(body?.position);
  const raw: string | undefined = body?.image_base64;
  if (!sessionId || !Number.isInteger(position) || position < 1 || position > 4 || !raw) {
    return NextResponse.json({ error: "session_id, position and image_base64 are required." }, { status: 400 });
  }

  const base64 = raw.startsWith("data:") ? raw.slice(raw.indexOf(",") + 1) : raw;
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length === 0 || bytes.length > MAX_BYTES) {
    return NextResponse.json({ error: "Photo is empty or larger than 6 MB." }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const { data: guest } = await admin
    .from("booth_guests")
    .select("id, photos_deleted_at")
    .eq("session_id", sessionId)
    .eq("position", position)
    .maybeSingle();
  if (!guest) return NextResponse.json({ error: "Person not found in this session." }, { status: 404 });
  if (guest.photos_deleted_at) return NextResponse.json({ error: "This session has expired." }, { status: 410 });

  const path = `${sessionId}/${position}-photo.jpg`;
  const { error: upError } = await admin.storage
    .from(BOOTH_BUCKET)
    .upload(path, bytes, { contentType: "image/jpeg", upsert: true });
  if (upError) {
    console.error("[booth/photo] upload failed:", upError.message);
    return NextResponse.json({ error: "Could not save the photo." }, { status: 500 });
  }

  // A new photo (for example the solo retake) resets any earlier try-on.
  await admin
    .from("booth_guests")
    .update({ photo_path: path, tryon_path: null, tryon_status: "none" })
    .eq("id", guest.id);

  return NextResponse.json({ ok: true });
}
