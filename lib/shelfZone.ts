import type { CartItem } from "@/lib/styleCart";

// Which part of the bathroom a product lives in: the shower or the vanity.
// Shared by My Bathroom and the public share page (/shelf/[id]).
const IN_SHOWER_SET  = new Set(["shampoo","conditioner","deep-conditioner","deep conditioner","co-wash","cleanser"]);
const OUT_SHOWER_SET = new Set(["leave-in","styler","oil","serum","cream","gel","mousse","spray","dry shampoo","dry-shampoo"]);

// Leave-ins (including "Leave-In Conditioner") go on the vanity, not in the
// shower: they're applied after washing. Checked before the shower rules so
// a "conditioner" label or name can't pull them into the shower.
const LEAVE_IN_RE = /leave[\s-]?in/;

// Real category slugs (items picked from the routine carry one).
const SHOWER_SLUGS = new Set(["pre-shampoo", "shampoo", "co-wash", "conditioner", "deep-conditioner", "hair-mask", "treatment"]);
const VANITY_SLUGS = new Set([
  "leave-in", "dry-shampoo", "styler", "gel", "oil", "curl-cream", "mousse", "hairspray",
  "heat-protectant", "scalp-treatment", "volumizing", "shine-finishing", "butter",
]);

export function getShelfZone(item: CartItem): "shower" | "vanity" {
  if (item.product_type === "fake_hair" || item.product_type === "tool") return "vanity";
  const labels = (item.secondary_category_labels ?? []).map((l) => l.toLowerCase());
  if (labels.some((l) => LEAVE_IN_RE.test(l)) || LEAVE_IN_RE.test(item.product_name.toLowerCase())) return "vanity";
  // Routine-picked items carry their real category slug: trust it.
  if (item.category_slug) {
    if (SHOWER_SLUGS.has(item.category_slug)) return "shower";
    if (VANITY_SLUGS.has(item.category_slug)) return "vanity";
  }
  for (const l of labels) {
    if (IN_SHOWER_SET.has(l))  return "shower";
    if (OUT_SHOWER_SET.has(l)) return "vanity";
  }
  const name = item.product_name.toLowerCase();
  if (/dry shampoo/.test(name))                            return "vanity";
  if (/shampoo|wash|cleanser/.test(name))                  return "shower";
  if (/conditioner|mask|treatment/.test(name))             return "shower";
  return "vanity";
}
