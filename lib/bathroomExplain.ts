// Plain-language explanation of a product on the My Bathroom shelf: what it
// is, how it scored for this person, and why. Built from a live ScoreResult
// (scored against the current profile and algorithm), never from the score
// saved on the shelf item when it was added, which goes stale.

import { supabase } from "@/lib/supabase";
import {
  curlFamily,
  nameKeywordWhyCopyAddendum,
  scoreCatalogProducts,
  scoreTier,
  type ScoreContributor,
  type ScoreResult,
} from "@/lib/compatibility";
import { CLIMATE_LABELS, type ClimateZone } from "@/lib/locationFactors";
import { deriveLocationFactors } from "@/lib/profileLocation";
import { weightFitNote, weightPillLabel } from "@/lib/productWeight";

export type ProductMeta = {
  brand: string | null;
  categorySlug: string | null;
  size: string | null;
};

export type ExplainProfile = {
  curlType: string | null;
  porosity: string | null;
  zip: string | null;
  climate: string | null;
};

export type Tier = "green" | "amber" | "red";

export type ProductExplanation = {
  hasScore: boolean;
  score: number | null;
  tier: Tier | null;
  tierLabel: string | null;
  whatItIs: string;
  forYou: string;
  reasons: string[];
  helped: ScoreContributor[];
  hurt: ScoreContributor[];
  caveats: string[];
};

// Site score colors (same values as qoyl.live and the set review videos).
export const TIER_COLORS: Record<Tier, string> = {
  green: "#2D7A3D",
  amber: "#C4831A",
  red: "#B03030",
};

export const TIER_LABELS: Record<Tier, string> = {
  green: "Good match",
  amber: "Check ingredients",
  red: "Not recommended",
};

const CATEGORY_LABEL: Record<string, string> = {
  "pre-shampoo": "pre-shampoo treatment",
  shampoo: "shampoo",
  "dry-shampoo": "dry shampoo",
  hairspray: "hairspray",
  "co-wash": "co-wash",
  conditioner: "conditioner",
  "deep-conditioner": "deep conditioner",
  "hair-mask": "hair mask",
  "leave-in": "leave-in conditioner",
  detangler: "detangler",
  "heat-protectant": "heat protectant",
  styler: "styler",
  gel: "gel",
  oil: "oil or serum",
  "curl-cream": "curl cream",
  mousse: "mousse",
  "scalp-treatment": "scalp treatment",
  treatment: "treatment",
  volumizing: "volumizer",
  "shine-finishing": "shine and finishing product",
};

// One sentence on what each kind of product is for.
const CATEGORY_BLURB: Record<string, string> = {
  "pre-shampoo": "Applied before washing to protect hair from stripping.",
  shampoo: "Cleans the scalp and hair.",
  "dry-shampoo": "Absorbs oil between washes without water.",
  hairspray: "Holds a finished style in place.",
  "co-wash": "A conditioning cleanser that washes gently without stripping.",
  conditioner: "Softens and detangles after shampooing.",
  "deep-conditioner": "A richer conditioner left on longer for deeper moisture.",
  "hair-mask": "An intensive treatment used now and then for moisture or repair.",
  "leave-in": "Left in after washing to add moisture, slip and frizz control.",
  detangler: "Loosens knots so hair combs through with less breakage.",
  "heat-protectant": "Shields hair from heat styling.",
  styler: "Shapes and defines the style.",
  gel: "Holds curls or sleek styles in shape.",
  oil: "Seals in moisture and adds shine.",
  "curl-cream": "Defines curls and controls frizz.",
  mousse: "A light foam for volume and hold.",
  "scalp-treatment": "Cares for the scalp rather than the lengths.",
  treatment: "Targets a specific hair concern.",
  volumizing: "Adds lift and body.",
  "shine-finishing": "Adds shine and smooths the finish.",
};

export function describeProfile(p: ExplainProfile): string {
  const parts: string[] = [];
  if (p.curlType && p.curlType !== "not_sure") parts.push(`${p.curlType} hair`);
  if (p.porosity && p.porosity !== "not_sure" && p.porosity !== "not sure") parts.push(`${p.porosity} porosity`);
  const zipClimate = deriveLocationFactors(p.zip)?.climate ?? null;
  const climate = (zipClimate ?? p.climate) as ClimateZone | null;
  if (climate && CLIMATE_LABELS[climate]) parts.push(`${CLIMATE_LABELS[climate].toLowerCase()} climate`);
  return parts.length > 0 ? parts.join(", ") : "your profile";
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function buildProductExplanation(
  result: ScoreResult | null,
  meta: ProductMeta,
  profile: ExplainProfile,
  productName: string
): ProductExplanation {
  const slug = meta.categorySlug;
  const categoryWord = (slug && CATEGORY_LABEL[slug]) || "hair care product";
  const brandPart = meta.brand ? ` from ${meta.brand}` : "";
  const sizePart = meta.size ? ` (${meta.size})` : "";
  const blurb = slug ? CATEGORY_BLURB[slug] : null;
  const forYou = describeProfile(profile);

  const base = {
    forYou,
    reasons: [] as string[],
    helped: [] as ScoreContributor[],
    hurt: [] as ScoreContributor[],
    caveats: [] as string[],
  };
  const whatItIs = (weightText: string | null) =>
    [`${productName} is a ${categoryWord}${brandPart}${sizePart}.`, blurb, weightText].filter(Boolean).join(" ");

  if (!result || !result.hasIngredientData) {
    return {
      ...base,
      hasScore: false,
      score: null,
      tier: null,
      tierLabel: null,
      whatItIs: whatItIs(null),
      caveats: ["We don't have this product's ingredient list yet, so it can't be scored."],
    };
  }

  const score = Math.round(result.normalizedScore);
  const tier = scoreTier(score);
  const family = curlFamily(profile.curlType);
  const weightText = `${weightPillLabel(result.productWeight, slug)}.`;

  const reasons: string[] = [];
  const fit = weightFitNote(result.productWeight, family, profile.curlType, profile.porosity);
  if (fit) reasons.push(fit);
  const keyword = nameKeywordWhyCopyAddendum(result.nameKeywordMatch);
  if (keyword) {
    const text = keyword.replace(/^Note:\s*/, "");
    reasons.push(text.charAt(0).toUpperCase() + text.slice(1));
  }
  for (const i of result.interactionsDetected.slice(0, 2)) reasons.push(i.explanation);

  const caveats: string[] = [];
  if (result.unscoredIngredientCount > 0) {
    caveats.push(
      `${plural(result.unscoredIngredientCount, "ingredient has", "ingredients have")} no rating yet and counted as neutral.`
    );
  }
  if (result.formaldehydeReleasersPresent.length > 0) {
    caveats.push(`Contains a formaldehyde-releasing preservative (${result.formaldehydeReleasersPresent.join(", ")}).`);
  }

  return {
    hasScore: true,
    score,
    tier,
    tierLabel: TIER_LABELS[tier],
    whatItIs: whatItIs(weightText),
    forYou,
    reasons,
    helped: result.topHelped,
    hurt: result.topHurt,
    caveats,
  };
}

// ---- Loading (browser) -----------------------------------------------------

export type ShelfScoreData = {
  scores: Record<string, ScoreResult | null>;
  meta: Record<string, ProductMeta>;
};

// Scores every product against the CURRENT profile and fetches the brand,
// category and size shown in "what it is". Two small reads.
export async function loadShelfScoreData(productIds: string[]): Promise<ShelfScoreData> {
  const ids = Array.from(new Set(productIds.filter(Boolean)));
  if (ids.length === 0) return { scores: {}, meta: {} };

  const [outcomes, metaRows] = await Promise.all([
    scoreCatalogProducts(ids),
    supabase.from("catalog_products").select("id, size, catalog_brands(name), categories(slug)").in("id", ids),
  ]);

  const scores: Record<string, ScoreResult | null> = {};
  for (const id of ids) scores[id] = outcomes[id]?.result ?? null;

  const meta: Record<string, ProductMeta> = {};
  for (const row of metaRows.data ?? []) {
    const brand = row.catalog_brands as unknown as { name: string } | { name: string }[] | null;
    const cat = row.categories as unknown as { slug: string } | { slug: string }[] | null;
    meta[row.id as string] = {
      brand: (Array.isArray(brand) ? brand[0]?.name : brand?.name) ?? null,
      categorySlug: (Array.isArray(cat) ? cat[0]?.slug : cat?.slug) ?? null,
      size: (row.size as string | null) ?? null,
    };
  }
  return { scores, meta };
}
