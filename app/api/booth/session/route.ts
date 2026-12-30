import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { isBoothAuthorized } from "@/lib/booth/auth";
import { newShortCode } from "@/lib/booth/codes";
import { sweepExpiredPhotos } from "@/lib/booth/storage";
import { BOOTH_COLORS, BOOTH_LOOKS } from "@/lib/boothLooks";
import { clientIp, rateLimitOk } from "@/lib/rateLimit";

// Called by the kiosk after payment, once per group. Makes the session and one
// row per person, each with its own short code for the QR on that person's strip.
//
// Body: {
//   event?: string,                     // booth_events.slug; unknown slugs are created
//   payment_status?: "paid" | "comped", // default "paid"
//   payment_ref?: string,               // card reader receipt id
//   party: [{ look_id?: string, color_id?: string | null, no_style?: boolean }]  // 1 to 4
// }

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://qoyl.live";
const LOOK_IDS = new Set(BOOTH_LOOKS.map((l) => l.id));
const COLOR_IDS = new Set(BOOTH_COLORS.map((c) => c.id));

type PartyInput = { look_id?: string; color_id?: string | null; no_style?: boolean };

export async function POST(request: Request) {
  if (!isBoothAuthorized(request)) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  if (!(await rateLimitOk(`booth-session:${clientIp(request)}`, 30, 3600))) {
    return NextResponse.json({ error: "Too many sessions. Try again shortly." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const party: PartyInput[] | undefined = body?.party;
  if (!Array.isArray(party) || party.length < 1 || party.length > 4) {
    return NextResponse.json({ error: "party must have 1 to 4 people." }, { status: 400 });
  }

  const guests: { position: number; look_id: string | null; color_id: string | null; no_style: boolean }[] = [];
  for (let i = 0; i < party.length; i++) {
    const p = party[i] ?? {};
    const noStyle = p.no_style === true;
    if (noStyle) {
      guests.push({ position: i + 1, look_id: null, color_id: null, no_style: true });
      continue;
    }
    if (!p.look_id || !LOOK_IDS.has(p.look_id)) {
      return NextResponse.json({ error: `Person ${i + 1}: unknown look_id.` }, { status: 400 });
    }
    const colorId = p.color_id ?? null;
    if (colorId !== null && !COLOR_IDS.has(colorId)) {
      return NextResponse.json({ error: `Person ${i + 1}: unknown color_id.` }, { status: 400 });
    }
    guests.push({ position: i + 1, look_id: p.look_id, color_id: colorId, no_style: false });
  }

  const paymentStatus = body?.payment_status === "comped" ? "comped" : "paid";
  const admin = getSupabaseAdmin();

  let eventId: string | null = null;
  const slug = typeof body?.event === "string" ? body.event.trim().toLowerCase().slice(0, 60) : "";
  if (slug) {
    const { data: ev } = await admin.from("booth_events").select("id").eq("slug", slug).maybeSingle();
    if (ev) eventId = ev.id;
    else {
      const { data: created } = await admin
        .from("booth_events")
        .insert({ slug, name: slug })
        .select("id")
        .single();
      eventId = created?.id ?? null;
    }
  }

  const { data: session, error: sessionError } = await admin
    .from("booth_sessions")
    .insert({
      event_id: eventId,
      party_size: guests.length,
      payment_status: paymentStatus,
      payment_ref: typeof body?.payment_ref === "string" ? body.payment_ref.slice(0, 120) : null,
    })
    .select("id")
    .single();
  if (sessionError || !session) {
    console.error("[booth/session] insert failed:", sessionError?.message);
    return NextResponse.json({ error: "Could not start the session." }, { status: 500 });
  }

  // Codes are random; on the rare collision, draw a new one for that person.
  const out: { position: number; guest_id: string; short_code: string; url: string; no_style: boolean }[] = [];
  for (const g of guests) {
    let saved: { id: string; short_code: string } | null = null;
    for (let attempt = 0; attempt < 5 && !saved; attempt++) {
      const code = newShortCode();
      const { data, error } = await admin
        .from("booth_guests")
        .insert({ session_id: session.id, ...g, short_code: code })
        .select("id, short_code")
        .single();
      if (!error && data) saved = data;
      else if (error && error.code !== "23505") {
        console.error("[booth/session] guest insert failed:", error.message);
        break;
      }
    }
    if (!saved) {
      await admin.from("booth_sessions").delete().eq("id", session.id);
      return NextResponse.json({ error: "Could not create a code for everyone." }, { status: 500 });
    }
    out.push({ position: g.position, guest_id: saved.id, short_code: saved.short_code, url: `${SITE}/c/${saved.short_code}`, no_style: g.no_style });
  }

  // Cheap housekeeping on real traffic: delete photos that are past 24 hours.
  sweepExpiredPhotos(50).catch(() => {});

  return NextResponse.json({ session_id: session.id, guests: out });
}
