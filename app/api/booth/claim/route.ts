import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { normalizeShortCode } from "@/lib/booth/codes";
import { createBoothCart } from "@/lib/booth/cart";
import { BOOTH_COLORS, BOOTH_LOOKS } from "@/lib/boothLooks";
import { clientIp, rateLimitOk } from "@/lib/rateLimit";

// The signed-in person claims the look on their strip. Header:
// Authorization: Bearer <supabase access token>. Body: { code }.
//
// The first person to sign in with a code owns it, so a photographed QR cannot
// be used to read someone else's cart later. Returns:
//   { kind: "cart", cart_id }   a look with its saved cart
//   { kind: "photos" }          a plain photo strip with no cart
export const maxDuration = 30;

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!(await rateLimitOk(`booth-claim:${clientIp(request)}`, 30, 3600))) {
    return NextResponse.json({ error: "Too many tries. Try again shortly." }, { status: 429 });
  }

  const admin = getSupabaseAdmin();
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  const user = userData?.user;
  if (userError || !user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const body = await request.json().catch(() => null);
  const code = normalizeShortCode(String(body?.code ?? ""));
  if (!code) return NextResponse.json({ error: "That code does not look right." }, { status: 400 });

  const { data: guest } = await admin
    .from("booth_guests")
    .select("id, look_id, color_id, no_style, claimed_by, cart_id")
    .eq("short_code", code)
    .maybeSingle();
  if (!guest) return NextResponse.json({ error: "We could not find that strip." }, { status: 404 });

  if (guest.claimed_by && guest.claimed_by !== user.id) {
    return NextResponse.json({ error: "This strip is already linked to another account." }, { status: 409 });
  }
  if (guest.claimed_by === user.id && guest.cart_id) return NextResponse.json({ kind: "cart", cart_id: guest.cart_id });
  if (guest.claimed_by === user.id && guest.no_style) return NextResponse.json({ kind: "photos" });

  // Take the claim only if nobody else did in the meantime.
  if (!guest.claimed_by) {
    const { data: won } = await admin
      .from("booth_guests")
      .update({ claimed_by: user.id, claimed_at: new Date().toISOString() })
      .eq("id", guest.id)
      .is("claimed_by", null)
      .select("id");
    if (!won || won.length === 0) {
      return NextResponse.json({ error: "This strip is already linked to another account." }, { status: 409 });
    }
  }

  if (guest.no_style) return NextResponse.json({ kind: "photos" });

  const look = BOOTH_LOOKS.find((l) => l.id === guest.look_id);
  if (!look) return NextResponse.json({ error: "Look not found." }, { status: 500 });
  const color = guest.color_id ? BOOTH_COLORS.find((c) => c.id === guest.color_id) ?? null : null;

  try {
    const { styleMatchId, cartId } = await createBoothCart({ userId: user.id, look, color });
    await admin.from("booth_guests").update({ style_match_id: styleMatchId, cart_id: cartId }).eq("id", guest.id);
    return NextResponse.json({ kind: "cart", cart_id: cartId });
  } catch (err) {
    console.error("[booth/claim] cart build failed:", err);
    // Keep the claim; the same person can retry and will rebuild the cart.
    return NextResponse.json({ error: "We could not build your cart. Please try again." }, { status: 500 });
  }
}
