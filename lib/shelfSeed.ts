// Builds the My Bathroom shelf from the SAME personalized picks the routine
// uses (lib/routineProducts.ts), plus a few extra high-scoring suggestions.
//
// Before this, the shelf had its own simpler picker (top global average score
// per category) that did not match the routine and never changed when a
// person's climate, concerns or the scoring algorithm changed.
//
// Pure functions only, so the rules can be checked without a database
// (scripts/shelf-check.ts).

import type { CartItem } from "@/lib/styleCart";
import type { RoutineProductCandidate, RoutineProductPick } from "@/lib/routineProducts";
import { deriveLocationFactors } from "@/lib/profileLocation";

// Bump this whenever scoring or pick rules change in a way that should
// refresh everyone's shelf on their next visit.
export const SHELF_SEED_VERSION = "2026-12-10.1";

// Re-pick at least this often, so new catalogue products and updated prices
// reach the shelf even when the profile has not changed.
export const SHELF_SEED_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const MAX_SUGGESTIONS = 4;
// Same cut-off as the green "Good match" tier.
export const SUGGESTION_MIN_SCORE = 70;

export type SeedProfile = {
  curl_type: string | null;
  porosity: string | null;
  scalp_condition: string | null;
  zip_code: string | null;
  climate: string | null;
  hair_concerns: string[] | null;
  color_treated: unknown;
  budget_range: string | null;
  routine_focus: string | null;
  extensions: string | null;
  extension_type: string[] | null;
  shower_filter: string | null;
  strand_thickness: string | null;
};

// Everything that can change which products are picked, so a profile edit
// (or a zip change that moves the climate) rebuilds the shelf.
export function buildShelfSeedKey(p: SeedProfile): string {
  const climate = deriveLocationFactors(p.zip_code)?.climate ?? p.climate ?? "";
  const colorTreated = p.color_treated === true || p.color_treated === "yes" ? "yes" : "no";
  return [
    SHELF_SEED_VERSION,
    p.curl_type ?? "",
    p.porosity ?? "",
    p.scalp_condition ?? "",
    climate,
    [...(p.hair_concerns ?? [])].sort().join("+"),
    colorTreated,
    p.budget_range ?? "",
    p.routine_focus ?? "",
    p.extensions ?? "",
    [...(p.extension_type ?? [])].sort().join("+"),
    p.shower_filter ?? "",
    p.strand_thickness ?? "",
  ].join("|");
}

// True when the shelf was already built for this exact profile and is recent.
// Items without a seed key (the old picker's items) are never current.
export function isSeedCurrent(items: CartItem[], key: string, nowMs: number): boolean {
  const seeded = items.filter((i) => i.shelf_source === "routine" || i.shelf_source === "suggestion");
  if (seeded.length === 0) return false;
  return seeded.every((i) => {
    if (i.shelf_seed_key !== key || !i.shelf_seeded_at) return false;
    const at = Date.parse(i.shelf_seeded_at);
    return Number.isFinite(at) && nowMs - at < SHELF_SEED_MAX_AGE_MS;
  });
}

function itemFrom(
  c: RoutineProductCandidate,
  pick: RoutineProductPick,
  source: "routine" | "suggestion"
): CartItem {
  return {
    product_id: c.productId,
    product_name: c.productName,
    product_type: "product",
    // Qoyl fulfills all shelf products, no external retailer link exposed.
    seller_type: "qoyl_seller",
    seller_url: "/store/checkout",
    affiliate_url: null,
    price_estimate: c.priceUsd,
    compat_score: Math.round(c.score),
    quantity: 1,
    status: "pending",
    // Left empty on purpose: /api/shelf fills it from processed_image_url
    // (background removed) when available.
    image_url: null,
    secondary_category_labels: [pick.categoryLabel],
    shelf_source: source,
    category_slug: pick.searchCategorySlug,
    routine_category: pick.category,
  };
}

// The routine's own primary pick for every category, in routine order,
// followed by the daily/refresh-day picks. One entry per product.
export function routineItemsFromPicks(
  picks: RoutineProductPick[],
  dailyPicks: RoutineProductPick[]
): CartItem[] {
  const items: CartItem[] = [];
  const used = new Set<string>();
  for (const pick of [...picks, ...dailyPicks]) {
    if (pick.noProductsYet || !pick.primary) continue;
    if (used.has(pick.primary.productId)) continue;
    used.add(pick.primary.productId);
    items.push(itemFrom(pick.primary, pick, "routine"));
  }
  return items;
}

// A few extra products that score well for this person but are not already
// the routine's pick: each category's runner-up (and the in-budget
// alternative when budget filtering is on). Best scores first, at most one
// per category so the extras are not all the same kind of product.
export function suggestionItems(
  picks: RoutineProductPick[],
  usedProductIds: Set<string>,
  max: number = MAX_SUGGESTIONS,
  minScore: number = SUGGESTION_MIN_SCORE
): CartItem[] {
  const pool: { c: RoutineProductCandidate; pick: RoutineProductPick }[] = [];
  for (const pick of picks) {
    if (pick.noProductsYet) continue;
    for (const c of [pick.alternate, pick.budgetAlternate]) {
      if (c && c.score >= minScore && !usedProductIds.has(c.productId)) pool.push({ c, pick });
    }
  }
  pool.sort((a, b) => b.c.score - a.c.score);

  const out: CartItem[] = [];
  const seenProducts = new Set<string>();
  const seenCategories = new Set<string>();
  for (const { c, pick } of pool) {
    if (out.length >= max) break;
    if (seenProducts.has(c.productId) || seenCategories.has(pick.searchCategorySlug)) continue;
    seenProducts.add(c.productId);
    seenCategories.add(pick.searchCategorySlug);
    out.push(itemFrom(c, pick, "suggestion"));
  }
  return out;
}

// Seeded items replace the old seeded items; anything the person added
// themselves is kept (unless the routine now picks that same product).
export function mergeShelf(existing: CartItem[], seeded: CartItem[]): CartItem[] {
  const seededIds = new Set(seeded.map((i) => i.product_id).filter(Boolean));
  const kept = existing.filter(
    (i) => i.shelf_source === "added" && !(i.product_id && seededIds.has(i.product_id))
  );
  return [...seeded, ...kept];
}

export function stampSeed(items: CartItem[], key: string, nowIso: string): CartItem[] {
  return items.map((i) =>
    i.shelf_source === "routine" || i.shelf_source === "suggestion"
      ? { ...i, shelf_seed_key: key, shelf_seeded_at: nowIso }
      : i
  );
}
