import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import type { CartItem } from "@/lib/styleCart";
import { isSampleItem } from "@/lib/sampleHair";

const DAY_MS = 24 * 60 * 60 * 1000;
const LOOKBACK_DAYS = 90;

// Real demand for added hair, from real Style Match looks. This is the
// number to show hair sellers: every figure is a count of actual looks or
// orders in the database. Demo walkthroughs (items tagged demo) are left out,
// and nothing is estimated, scaled or filled in. When a count is small the
// report says it is small.
type CartRow = {
  id: string;
  style_match_id: string | null;
  items: CartItem[] | null;
  checkout_status: string | null;
  created_at: string;
};
type MatchRow = { id: string; detected_style: string | null };

function rank(counts: Map<string, number>, limit: number) {
  return Array.from(counts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
}
const bump = (m: Map<string, number>, k: string | null | undefined, by = 1) => {
  if (!k) return;
  m.set(k, (m.get(k) ?? 0) + by);
};

export async function GET(request: Request) {
  if (!isAuthorizedAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const admin = getSupabaseAdmin();
  const since = new Date(Date.now() - LOOKBACK_DAYS * DAY_MS).toISOString();

  const { data: carts, error } = await admin
    .from("style_cart")
    .select("id, style_match_id, items, checkout_status, created_at")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(5000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const real = ((carts ?? []) as CartRow[]).filter(
    (c) => Array.isArray(c.items) && !c.items.some((i) => i.demo === true)
  );
  const withHair = real.filter((c) => c.items!.some((i) => i.product_type === "fake_hair"));

  const matchIds = Array.from(new Set(withHair.map((c) => c.style_match_id).filter(Boolean))) as string[];
  const styleByMatch = new Map<string, string>();
  for (let i = 0; i < matchIds.length; i += 200) {
    const { data } = await admin.from("style_matches").select("id, detected_style").in("id", matchIds.slice(i, i + 200));
    for (const m of (data ?? []) as MatchRow[]) if (m.detected_style) styleByMatch.set(m.id, m.detected_style);
  }

  const now = Date.now();
  const styles = new Map<string, number>();
  const materials = new Map<string, number>();
  const lengths = new Map<string, number>();
  const colors = new Map<string, number>();
  const packsByStyle = new Map<string, number>();
  let packs = 0;
  let hairSpend = 0;
  let pricedHair = 0;
  let sampleLooks = 0;
  let realSellerLooks = 0;
  let lastWeek = 0;
  let lastMonth = 0;
  let sharedOrBought = 0;

  for (const c of withHair) {
    const t = new Date(c.created_at).getTime();
    if (t >= now - 7 * DAY_MS) lastWeek++;
    if (t >= now - 30 * DAY_MS) lastMonth++;
    if (c.checkout_status === "shared" || c.checkout_status === "purchased") sharedOrBought++;
    const style = (c.style_match_id && styleByMatch.get(c.style_match_id)) || "Unknown style";
    bump(styles, style);
    const hair = c.items!.find((i) => i.product_type === "fake_hair")!;
    if (isSampleItem(hair)) sampleLooks++;
    else realSellerLooks++;
    const q = hair.quantity ?? 1;
    packs += q;
    bump(packsByStyle, style, q);
    bump(materials, hair.hair_material ?? "not recorded");
    bump(lengths, hair.length_label ?? "not recorded");
    bump(colors, hair.matched_color ?? "not recorded");
    if (hair.price_estimate != null) {
      hairSpend += hair.price_estimate * q;
      pricedHair++;
    }
  }

  // Real paid orders that include hair (sample hair is never charged, so these are real sales).
  const { data: orders } = await admin
    .from("store_orders")
    .select("id, status, items, total_usd, created_at")
    .gte("created_at", since)
    .in("status", ["paid", "fulfilling", "shipped", "completed"]);
  const hairOrders = (orders ?? []).filter(
    (o) => Array.isArray(o.items) && (o.items as CartItem[]).some((i) => i.product_type === "fake_hair")
  );

  // Seller exposure: real listings shown and clicked (sample hair is never logged).
  const { data: imps } = await admin
    .from("style_match_product_impressions")
    .select("impression_type, hair_seller_id")
    .gte("created_at", since)
    .not("fake_hair_product_id", "is", null)
    .limit(20000);
  const shown = (imps ?? []).filter((i) => i.impression_type === "shopping_list_placement").length;
  const clicked = (imps ?? []).filter((i) => i.impression_type === "click_through").length;

  const avg = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) / 100 : null);

  return NextResponse.json({
    window_days: LOOKBACK_DAYS,
    generated_at: new Date().toISOString(),
    totals: {
      looks_with_hair: withHair.length,
      last_7_days: lastWeek,
      last_30_days: lastMonth,
      looks_shared_or_bought: sharedOrBought,
      looks_with_real_seller_hair: realSellerLooks,
      looks_with_sample_hair: sampleLooks,
      packs_needed: packs,
      avg_packs_per_look: avg(packs, withHair.length),
      avg_hair_spend_per_look_usd: avg(hairSpend, pricedHair),
      paid_orders_with_hair: hairOrders.length,
      seller_listings_shown: shown,
      seller_listing_clicks: clicked,
    },
    top_styles: rank(styles, 10).map((s) => ({ ...s, packs: packsByStyle.get(s.label) ?? 0 })),
    hair_material: rank(materials, 6),
    lengths: rank(lengths, 6),
    matched_colors: rank(colors, 8),
  });
}
