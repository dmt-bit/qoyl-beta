// Shared price-estimation logic used by both the checkout page (client-side
// display) and the checkout API (server-side Stripe line items). Keeping it
// in one place means the displayed total always matches what Stripe charges.

import type { CartItem } from "@/lib/styleCart";

// Category-based fallback prices (USD) for items with no catalog price_usd.
// Conservative mid-market estimates — used only as a last resort.
export function keywordPriceFallback(item: CartItem): number | null {
  if (item.product_type === "tutorial") return null;
  const n = item.product_name.toLowerCase();
  if (item.product_type === "tool") {
    if (n.includes("dryer") || n.includes("flat iron") || n.includes("curling")) return 39.99;
    if (n.includes("diffuser")) return 24.99;
    if (n.includes("brush") || n.includes("comb") || n.includes("detangl")) return 14.99;
    if (n.includes("bonnet") || n.includes("cap") || n.includes("wrap")) return 12.99;
    return 19.99;
  }
  // fake_hair — wigs, extensions, braiding hair, color
  if (item.product_type === "fake_hair") {
    if (n.includes("wig") || n.includes("lace front") || n.includes("full lace")) return 89.99;
    if (n.includes("closure") || n.includes("frontal")) return 59.99;
    if (n.includes("bundle") || n.includes("bundles") || n.includes("weft")) return 49.99;
    if (n.includes("clip-in") || n.includes("clip in") || n.includes("tape-in") || n.includes("tape in")) return 54.99;
    if (n.includes("crochet") || n.includes("knotless") || n.includes("box braid")) return 12.99;
    if (n.includes("braiding") || n.includes("jumbo braid") || n.includes("marley")) return 9.99;
    if (n.includes("loc") || n.includes("dreadlock")) return 14.99;
    if (n.includes("color") || n.includes("dye") || n.includes("tint") || n.includes("bleach")) return 14.99;
    if (n.includes("highlight") || n.includes("balayage")) return 24.99;
    return 29.99; // generic fake_hair fallback
  }
  // Hair care products
  if (n.includes("shampoo") || n.includes("conditioner") || n.includes("co-wash")) return 16.99;
  if (n.includes("mask") || n.includes("treatment") || n.includes("deep")) return 18.99;
  if (n.includes("oil") || n.includes("serum")) return 14.99;
  if (n.includes("leave-in") || n.includes("leave in")) return 15.99;
  if (n.includes("gel") || n.includes("mousse") || n.includes("cream")) return 13.99;
  if (n.includes("spray") || n.includes("mist")) return 12.99;
  return 15.99;
}

// Resolve the best price for a single item given an optional catalog price map.
// Returns null only for tutorials.
export function resolvePrice(
  item: CartItem,
  priceById: Map<string, number>
): number | null {
  if (item.price_estimate != null && item.price_estimate > 0) return item.price_estimate;
  if (item.product_id && priceById.has(item.product_id)) return priceById.get(item.product_id)!;
  // Kit supplies are covered by the flat accessories and tools fee, so only the
  // fee line is charged. Never a keyword guess.
  if (item.kit_item) return null;
  return keywordPriceFallback(item);
}

export type PriceBasis = "item" | "catalog" | "estimate" | "none";

// Same resolution order as resolvePrice, but also says where the number came
// from. "estimate" means a keyword guess, not a real retail price, so the UI
// can label it instead of presenting it as fact.
export function resolvePriceDetail(
  item: CartItem,
  priceById: Map<string, number>
): { price: number | null; basis: PriceBasis } {
  if (item.price_estimate != null && item.price_estimate > 0) {
    return { price: item.price_estimate, basis: "item" };
  }
  if (item.product_id && priceById.has(item.product_id)) {
    return { price: priceById.get(item.product_id)!, basis: "catalog" };
  }
  if (item.kit_item) return { price: null, basis: "none" };
  const guess = keywordPriceFallback(item);
  return { price: guess, basis: guess == null ? "none" : "estimate" };
}
