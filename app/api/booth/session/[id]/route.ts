import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { isBoothAuthorized } from "@/lib/booth/auth";
import { signedPhotoUrl } from "@/lib/booth/storage";

// The kiosk polls this on the "Making your looks" screen: one row per person
// with try-on status and a short-lived link to the finished photo.
export async function GET(request: Request, { params }: { params: { id: string } }) {
  if (!isBoothAuthorized(request)) return NextResponse.json({ error: "Not authorized." }, { status: 401 });

  const admin = getSupabaseAdmin();
  const { data: guests, error } = await admin
    .from("booth_guests")
    .select("id, position, look_id, color_id, no_style, short_code, tryon_status, photo_path, tryon_path, scan_count, claimed_at")
    .eq("session_id", params.id)
    .order("position");
  if (error) return NextResponse.json({ error: "Could not load the session." }, { status: 500 });
  if (!guests || guests.length === 0) return NextResponse.json({ error: "Session not found." }, { status: 404 });

  const people = await Promise.all(
    guests.map(async (g) => ({
      position: g.position,
      guest_id: g.id,
      look_id: g.look_id,
      color_id: g.color_id,
      no_style: g.no_style,
      short_code: g.short_code,
      has_photo: Boolean(g.photo_path),
      tryon_status: g.tryon_status,
      tryon_url: await signedPhotoUrl(g.tryon_path),
      scan_count: g.scan_count,
      claimed: Boolean(g.claimed_at),
    }))
  );
  return NextResponse.json({ session_id: params.id, guests: people });
}
