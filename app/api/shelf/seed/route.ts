import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { isColorTreatedYes } from "@/lib/compatibility";
import { getDailyRefreshProducts, getRoutineProductPicks } from "@/lib/routineProducts";
import {
  buildShelfSeedKey,
  isSeedCurrent,
  mergeShelf,
  routineItemsFromPicks,
  stampSeed,
  suggestionItems,
} from "@/lib/shelfSeed";
import type { CartItem } from "@/lib/styleCart";

// Builds the user's My Bathroom shelf from the same personalized picks the
// routine uses (getRoutineProductPicks / getDailyRefreshProducts), plus a few
// extra high-scoring suggestions. Called on every /dashboard visit and when
// the profile changes.
//
// Cheap when nothing changed: the shelf carries a fingerprint of the profile
// and scoring version it was built from (lib/shelfSeed.ts), and a matching,
// recent shelf is returned as is. Otherwise the picks are recomputed, so a new
// zip (climate), concern, budget, or an algorithm update reaches the shelf.
// Products the person added themselves are kept.

export const maxDuration = 60;

// Fills in product photos (processed image first, then the original) for any
// shelf item that has none. The seed returns items straight to the page, so
// the photos have to be on them here, not left for a later /api/shelf call.
async function withImages(
  admin: ReturnType<typeof getSupabaseAdmin>,
  items: CartItem[]
): Promise<{ items: CartItem[]; changed: boolean }> {
  const missing = items.filter((i) => !i.image_url && i.product_id).map((i) => i.product_id as string);
  if (missing.length === 0) return { items, changed: false };

  const { data: rows } = await admin
    .from("catalog_products")
    .select("id, processed_image_url, image_url")
    .in("id", missing);

  const urls = new Map<string, string>();
  for (const r of rows ?? []) {
    const url = (r.processed_image_url as string | null) ?? (r.image_url as string | null);
    if (url) urls.set(r.id as string, url);
  }

  let changed = false;
  const filled = items.map((item) => {
    const url = item.product_id ? urls.get(item.product_id as string) : undefined;
    if (!item.image_url && url) {
      changed = true;
      return { ...item, image_url: url };
    }
    return item;
  });
  return { items: filled, changed };
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const userId: string | undefined = body?.user_id;

  if (!userId) {
    return NextResponse.json({ error: "user_id is required." }, { status: 400 });
  }

  const admin = getSupabaseAdmin();

  const [{ data: existing }, { data: profile }] = await Promise.all([
    admin
      .from("style_cart")
      .select("id, items")
      .eq("user_id", userId)
      .is("style_match_id", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from("hair_profiles")
      .select(
        "curl_type, porosity, scalp_condition, zip_code, climate, hair_concerns, color_treated, budget_range, routine_focus, extensions, extension_type, shower_filter, strand_thickness"
      )
      .eq("user_id", userId)
      .maybeSingle(),
  ]);

  const existingItems: CartItem[] = Array.isArray(existing?.items) ? (existing!.items as CartItem[]) : [];

  const key = buildShelfSeedKey({
    curl_type: profile?.curl_type ?? null,
    porosity: profile?.porosity ?? null,
    scalp_condition: profile?.scalp_condition ?? null,
    zip_code: profile?.zip_code ?? null,
    climate: profile?.climate ?? null,
    hair_concerns: profile?.hair_concerns ?? null,
    color_treated: profile?.color_treated ?? null,
    budget_range: profile?.budget_range ?? null,
    routine_focus: profile?.routine_focus ?? null,
    extensions: profile?.extensions ?? null,
    extension_type: profile?.extension_type ?? null,
    shower_filter: profile?.shower_filter ?? null,
    strand_thickness: profile?.strand_thickness ?? null,
  });

  if (existing && isSeedCurrent(existingItems, key, Date.now())) {
    // A shelf seeded before photos were filled in gets them now, and keeps them.
    const filled = await withImages(admin, existingItems);
    if (filled.changed) {
      await admin.from("style_cart").update({ items: filled.items }).eq("id", existing.id);
    }
    return NextResponse.json({ cart_id: existing.id, items: filled.items, seeded: false });
  }

  const porosity = profile?.porosity ?? null;
  const curlType = profile?.curl_type ?? null;
  const hairConcerns = profile?.hair_concerns ?? null;
  const colorTreated = isColorTreatedYes(profile?.color_treated);
  const budgetRange = profile?.budget_range ?? null;

  // Exactly what /api/routine computes for the My Routine page.
  let picks, dailyPicks;
  try {
    [picks, dailyPicks] = await Promise.all([
      getRoutineProductPicks(porosity, curlType, hairConcerns, colorTreated, budgetRange),
      getDailyRefreshProducts(porosity, curlType, hairConcerns, profile?.scalp_condition ?? null, colorTreated, budgetRange),
    ]);
  } catch (err) {
    console.error("[shelf/seed] Failed to compute routine picks:", err);
    return NextResponse.json({ cart_id: null, items: [], seeded: false });
  }

  const routineItems = routineItemsFromPicks(picks, dailyPicks);
  if (routineItems.length === 0) {
    console.error("[shelf/seed] No routine products available for", userId);
    return NextResponse.json({ cart_id: null, items: [], seeded: false });
  }

  const usedIds = new Set(routineItems.map((i) => i.product_id as string));
  const suggestions = suggestionItems(picks, usedIds);

  const nowIso = new Date().toISOString();
  const merged = mergeShelf(existingItems, stampSeed([...routineItems, ...suggestions], key, nowIso));
  const { items } = await withImages(admin, merged);

  console.log(
    `[shelf/seed] ${userId}: ${routineItems.length} routine + ${suggestions.length} suggested, kept ${items.length - routineItems.length - suggestions.length} added`
  );

  if (existing) {
    const { error: updateError } = await admin.from("style_cart").update({ items }).eq("id", existing.id);
    if (updateError) {
      console.error("[shelf/seed] Failed to update shelf:", updateError.message);
      return NextResponse.json({ cart_id: null, items: [], seeded: false });
    }
    return NextResponse.json({ cart_id: existing.id, items, seeded: true });
  }

  const { data: created, error: createError } = await admin
    .from("style_cart")
    .insert({ user_id: userId, style_match_id: null, items, checkout_status: "draft" })
    .select("id")
    .single();

  if (createError || !created) {
    console.error("[shelf/seed] Failed to create shelf:", createError?.message);
    return NextResponse.json({ error: createError?.message ?? "Failed to create shelf." }, { status: 500 });
  }
  return NextResponse.json({ cart_id: created.id, items, seeded: true });
}
