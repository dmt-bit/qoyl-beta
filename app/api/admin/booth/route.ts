import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import { BOOTH_COLORS, BOOTH_LOOKS } from "@/lib/boothLooks";

// Photobooth numbers for one event (or all events): who came, who picked what,
// how many scanned their strip, signed in and opened a cart. Every figure is a
// count of real rows. Header: x-admin-password. Optional ?event=<slug>.

type SessionRow = { id: string; event_id: string | null; party_size: number; payment_status: string; created_at: string };
type GuestRow = {
  session_id: string;
  look_id: string | null;
  color_id: string | null;
  no_style: boolean;
  tryon_status: string;
  scan_count: number;
  claimed_at: string | null;
  cart_id: string | null;
};

function rank(counts: Map<string, number>, limit = 10) {
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label, count]) => ({ label, count }));
}

export async function GET(request: Request) {
  if (!isAuthorizedAdmin(request)) return NextResponse.json({ error: "Not authorized." }, { status: 401 });

  const admin = getSupabaseAdmin();
  const slug = new URL(request.url).searchParams.get("event");

  const { data: events } = await admin.from("booth_events").select("id, slug, name").order("created_at", { ascending: false });

  let eventId: string | null = null;
  if (slug) {
    eventId = (events ?? []).find((e) => e.slug === slug)?.id ?? null;
    if (!eventId) return NextResponse.json({ error: "Event not found." }, { status: 404 });
  }

  let sq = admin.from("booth_sessions").select("id, event_id, party_size, payment_status, created_at").limit(5000);
  if (eventId) sq = sq.eq("event_id", eventId);
  const { data: sessionData } = await sq;
  const sessions = (sessionData ?? []) as SessionRow[];

  const ids = sessions.map((s) => s.id);
  let guests: GuestRow[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await admin
      .from("booth_guests")
      .select("session_id, look_id, color_id, no_style, tryon_status, scan_count, claimed_at, cart_id")
      .in("session_id", ids.slice(i, i + 200));
    guests = guests.concat((data ?? []) as GuestRow[]);
  }

  const cartIds = guests.map((g) => g.cart_id).filter((x): x is string => Boolean(x));
  let sharedOrBought = 0;
  for (let i = 0; i < cartIds.length; i += 200) {
    const { data } = await admin.from("style_cart").select("checkout_status").in("id", cartIds.slice(i, i + 200));
    for (const c of data ?? []) if (c.checkout_status === "shared" || c.checkout_status === "purchased") sharedOrBought++;
  }

  const lookName = new Map(BOOTH_LOOKS.map((l) => [l.id, l.name]));
  const colorName = new Map(BOOTH_COLORS.map((c) => [c.id, c.label]));
  const looks = new Map<string, number>();
  const colors = new Map<string, number>();
  const party = new Map<string, number>();
  const tryon = new Map<string, number>();
  for (const s of sessions) party.set(`${s.party_size}`, (party.get(`${s.party_size}`) ?? 0) + 1);
  for (const g of guests) {
    if (g.look_id) looks.set(lookName.get(g.look_id) ?? g.look_id, (looks.get(lookName.get(g.look_id) ?? g.look_id) ?? 0) + 1);
    if (!g.no_style) {
      const c = g.color_id ? colorName.get(g.color_id) ?? g.color_id : "Kept their own color";
      colors.set(c, (colors.get(c) ?? 0) + 1);
      tryon.set(g.tryon_status, (tryon.get(g.tryon_status) ?? 0) + 1);
    }
  }

  const people = guests.length;
  return NextResponse.json({
    generated_at: new Date().toISOString(),
    event: slug,
    events: (events ?? []).map((e) => ({ slug: e.slug, name: e.name })),
    totals: {
      sessions: sessions.length,
      people,
      paid_sessions: sessions.filter((s) => s.payment_status === "paid").length,
      with_style: guests.filter((g) => !g.no_style).length,
      no_style: guests.filter((g) => g.no_style).length,
      scanned: guests.filter((g) => g.scan_count > 0).length,
      signed_in: guests.filter((g) => g.claimed_at).length,
      carts: cartIds.length,
      carts_shared_or_bought: sharedOrBought,
    },
    party_sizes: rank(party, 4),
    top_looks: rank(looks),
    top_colors: rank(colors),
    tryon_status: rank(tryon, 6),
  });
}
