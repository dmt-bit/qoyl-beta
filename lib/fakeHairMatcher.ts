import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { slugifyStyleName } from "@/lib/brandCatalogProducts";
import type { HairAdditionPreference } from "@/lib/hairAdditionPreference";
import type { InstallType } from "@/lib/installTypes";
import { scoreHairFit, type HairFit, type HairMaterial } from "@/lib/hairFit";
import { SAMPLE_BRAND, SAMPLE_HAIR, isWigInstall, sampleSuitsStyle } from "@/lib/sampleHair";

// Server-only (service-role reads of fake_hair_products_live/color_compatibility,
// which are shared with qoyl-business). Reached from the client shopping
// list through app/api/style-match/fake-hair-products, never imported into
// a "use client" file except as a type.

export type FakeHairMatchInput = {
  styleName: string;
  hairPreference: HairAdditionPreference | null;
  curlType: string | null;
  // Free text from the photo analysis or the profile's color_type.
  hairColor: string | null;
  // Free text ("long", "shoulder length") used only to pick a pack count.
  hairLength: string | null;
  /** How the look will be installed. Steers sample hair (wig vs braiding hair) and the fit reasons. */
  installType?: InstallType | null;
  /**
   * The photobooth passes the color the person CHOSE for the hair, as hair color
   * codes sold today (["1","1B"], ["613"]). When set, a product matches only if it
   * comes in one of these codes, instead of blending to the wearer's natural color.
   * An empty array means no hair comes in that shade, so nothing counts as a match.
   * Leave undefined for the normal Style Match behavior.
   */
  targetColorCodes?: string[] | null;
  limit?: number;
};

export type FakeHairMatch = {
  id: string;
  brand_account_id: string;
  brand_name: string;
  product_name: string;
  hair_type: string | null;
  hair_preference: string | null;
  price_per_pack_usd: number | null;
  can_be_heat_styled: boolean;
  product_url: string;
  packs_recommended: number | null;
  packs_length_label: string | null;
  is_featured: boolean;
  placement_type: "catalog_match" | "generic_amazon";
  color_matched: boolean;
  matched_color: string | null;
  /** Ordering score kept for compatibility; fit_score is the 0 to 100 number shown to people. */
  score: number;
  shed_rating: number | null;
  /** 0 to 100 fit for this person and style (see lib/hairFit.ts). */
  fit_score: number;
  fit_label: HairFit["label"];
  /** Plain-language reasons this hair was picked, shown on the card. */
  reasons: string[];
  /** Built-in sample hair, not a real seller listing. Never charged, never counted as seller impressions. */
  is_sample: boolean;
};

type ProductRow = {
  id: string;
  brand_id: string;
  product_name: string;
  hair_type: string | null;
  compatible_styles: string[] | null;
  blends_with_curl_types: string[] | null;
  available_colors: string[] | null;
  price_per_pack_usd: number | null;
  packs_needed_by_length: Record<string, number> | null;
  can_be_heat_styled: boolean | null;
  hair_preference: string | null;
  product_url: string | null;
  amazon_asin: string | null;
  shed_rating: number | null;
  fake_hair_brand_accounts: { company_name: string; tier: string | null; status: string } | null;
};

const PREFERENCE_TO_MATERIAL: Record<string, string> = {
  human_hair_only: "human",
  synthetic_only: "synthetic",
  heat_resistant_synthetic: "heat_resistant_synthetic",
};

const norm = (s: string) => s.toLowerCase().trim().replace(/[\s-]+/g, "_");

export function hairColorFamily(text: string | null): string | null {
  if (!text) return null;
  const t = text.toLowerCase();
  // Order matters: "copper red / auburn" must hit auburn before red.
  if (/auburn|copper/.test(t)) return "auburn";
  if (/red|burgundy|ginger/.test(t)) return "red";
  if (/blond|honey|platinum/.test(t)) return "blonde";
  if (/gr[ae]y|silver|white/.test(t)) return "gray";
  if (/dark brown|espresso|chocolate/.test(t)) return "dark_brown";
  if (/brown|chestnut|caramel/.test(t)) return "brown";
  if (/black|jet/.test(t)) return "black";
  return null;
}

// Heuristic: the style's hair_length text -> which packs_needed_by_length
// bucket to quote. Defaults to bra_strap when unknown.
function lengthBucket(text: string | null): { key: string; label: string } {
  const t = (text ?? "").toLowerCase();
  if (/hip|extra|very long/.test(t)) return { key: "hip", label: "hip length" };
  if (/waist/.test(t)) return { key: "waist", label: "waist length" };
  if (/short|shoulder|chin|bob/.test(t)) return { key: "shoulder", label: "shoulder length" };
  if (/long/.test(t)) return { key: "waist", label: "waist length" };
  return { key: "bra_strap", label: "bra-strap length" };
}

function productUrl(row: ProductRow): string | null {
  return row.product_url ?? (row.amazon_asin ? `https://www.amazon.com/dp/${row.amazon_asin}` : null);
}

// Real sellers first. Sample hair fills in only when no seller listing fits,
// so partners are never pushed down by placeholders.
export async function matchFakeHairProducts(input: FakeHairMatchInput): Promise<FakeHairMatch[]> {
  if (input.hairPreference === "natural_hair_only") return [];
  let real: FakeHairMatch[] = [];
  try {
    real = await matchRealSellerHair(input);
  } catch (e) {
    console.error("[fakeHairMatcher] real seller match failed, using samples:", e);
  }
  if (real.length > 0) return real;
  return matchSampleHair(input);
}

// How well each color code suits each hair color family, 0 to 100. Mirrors the
// idea of the color_compatibility table for the sample catalog only.
const SAMPLE_COLOR_FIT: Record<string, Record<string, number>> = {
  black: { "1": 100, "1B": 95, "2": 55, "4": 30 },
  dark_brown: { "2": 100, "1B": 80, "4": 85, "1": 45 },
  brown: { "4": 100, "30": 80, "2": 75, "1B": 50 },
  auburn: { "350": 100, "30": 75, "4": 55 },
  red: { "350": 100, "30": 55 },
  blonde: { "27": 100, "613": 90, "30": 50 },
  gray: { "613": 40 },
};

// Pure: no database. Picks sample hair for the style and install, scored by the
// same scorer as real listings. Returns [] when nothing sensible applies.
export function matchSampleHair(input: FakeHairMatchInput): FakeHairMatch[] {
  if (input.hairPreference === "natural_hair_only") return [];
  const install = input.installType ?? null;
  const family = hairColorFamily(input.hairColor);
  const bucket = lengthBucket(input.hairLength);
  const wigInstall = isWigInstall(install);
  const wanted = input.hairPreference ? PREFERENCE_TO_MATERIAL[input.hairPreference] : undefined;

  const out: FakeHairMatch[] = [];
  for (const p of SAMPLE_HAIR) {
    const suits = sampleSuitsStyle(p, input.styleName, install);
    if (!suits.eligible) continue;
    if (wanted && p.material !== wanted) continue;

    let matchedColor: string | null = null;
    let best = 0;
    if (input.targetColorCodes) {
      // A chosen color: exact codes only.
      const hit = p.colors.find((c) => input.targetColorCodes!.includes(c));
      if (hit) {
        matchedColor = hit;
        best = 100;
      }
    } else if (family) {
      for (const c of p.colors) {
        const q = SAMPLE_COLOR_FIT[family]?.[c] ?? 0;
        if (q > best) {
          best = q;
          matchedColor = c;
        }
      }
    }
    const packs = p.packsByLength[bucket.key as keyof typeof p.packsByLength];
    const fit = scoreHairFit(
      {
        styleExact: suits.exact,
        styleWildcard: false,
        material: p.material,
        canHeatStyle: p.canHeatStyle,
        blendsWithCurlTypes: p.blendsWithCurlTypes,
        colorMatch: matchedColor ? { color: matchedColor, quality: best } : null,
        packs,
        shedRating: p.shedRating,
        features: p.features,
      },
      {
        styleName: input.styleName,
        hairPreference: input.hairPreference,
        curlType: input.curlType,
        colorFamily: family,
        lengthLabel: bucket.label,
        isWigInstall: wigInstall,
      }
    );
    out.push({
      id: p.id,
      brand_account_id: "sample",
      brand_name: SAMPLE_BRAND,
      product_name: p.name,
      hair_type: p.material,
      hair_preference: p.material,
      price_per_pack_usd: p.pricePerPackUsd,
      can_be_heat_styled: p.canHeatStyle,
      product_url: "",
      packs_recommended: packs,
      packs_length_label: bucket.label,
      is_featured: false,
      placement_type: "catalog_match",
      color_matched: matchedColor !== null,
      matched_color: matchedColor,
      score: fit.score,
      shed_rating: p.shedRating,
      fit_score: fit.score,
      fit_label: fit.label,
      reasons: fit.reasons,
      is_sample: true,
    });
  }
  out.sort((a, b) => b.fit_score - a.fit_score || (a.shed_rating ?? 99) - (b.shed_rating ?? 99) || a.id.localeCompare(b.id));
  return out.slice(0, input.limit ?? 4);
}

// Matching: style -> hair type -> scoring, then tier-aware ordering.
async function matchRealSellerHair(input: FakeHairMatchInput): Promise<FakeHairMatch[]> {
  const admin = getSupabaseAdmin();

  // 1. Style. compatible_styles are seller-entered (box_braids, ...), so
  //    compare against both slug spellings plus an all-styles wildcard.
  const slug = slugifyStyleName(input.styleName);
  const candidates = Array.from(new Set([slug, norm(slug), norm(input.styleName), "all-styles", "all_styles"]));

  const { data, error } = await admin
    .from("fake_hair_products_live")
    .select(
      "id, brand_id, product_name, hair_type, compatible_styles, blends_with_curl_types, available_colors, price_per_pack_usd, packs_needed_by_length, can_be_heat_styled, hair_preference, product_url, amazon_asin, shed_rating, fake_hair_brand_accounts(company_name, tier, status)"
    )
    .eq("in_stock", true)
    .overlaps("compatible_styles", candidates);

  if (error || !data) {
    console.error("[fakeHairMatcher] product query failed:", error);
    return [];
  }

  const activeRows = (data as unknown as ProductRow[]).filter(
    (r) =>
      r.fake_hair_brand_accounts &&
      ["approved", "active"].includes(r.fake_hair_brand_accounts.status) &&
      productUrl(r)
  );

  // 2. Hair type (material). A product with no stated material passes.
  const material = input.hairPreference ? PREFERENCE_TO_MATERIAL[input.hairPreference] : undefined;
  const typed = activeRows.filter((r) => !material || !r.hair_preference || r.hair_preference === material);
  if (typed.length === 0) return [];

  // 3. Scoring: curl-type blend + color match.
  const family = hairColorFamily(input.hairColor);
  const colorScores = new Map<string, number>();
  if (input.targetColorCodes) {
    for (const code of input.targetColorCodes) colorScores.set(code.toLowerCase(), 100);
  } else if (family) {
    const { data: colors } = await admin
      .from("color_compatibility")
      .select("product_color, match_score")
      .eq("hair_color_family", family);
    for (const c of colors ?? []) colorScores.set(String(c.product_color).toLowerCase(), c.match_score);
  }

  const bucket = lengthBucket(input.hairLength);
  const exactStyleKeys = new Set([slug, norm(slug), norm(input.styleName)]);
  const wigInstall = isWigInstall(input.installType ?? null);

  const scored: (FakeHairMatch & { _tierRank: number })[] = typed.map((r) => {
    let score = 0;
    if (input.curlType && (r.blends_with_curl_types ?? []).includes(input.curlType)) score += 30;

    let matchedColor: string | null = null;
    let best = 0;
    for (const color of r.available_colors ?? []) {
      const s = colorScores.get(color.toLowerCase()) ?? 0;
      if (s > best) {
        best = s;
        matchedColor = color;
      }
    }
    const colorMatched = matchedColor !== null;
    if (colorMatched) score += Math.round(best / 2);

    const packs = r.packs_needed_by_length?.[bucket.key];
    const tier = r.fake_hair_brand_accounts!.tier;
    const styles = (r.compatible_styles ?? []).map((x) => x.toLowerCase());
    const fit = scoreHairFit(
      {
        styleExact: styles.some((x) => exactStyleKeys.has(x) || exactStyleKeys.has(norm(x))),
        styleWildcard: styles.some((x) => x === "all-styles" || x === "all_styles"),
        material: (r.hair_preference as HairMaterial | null) ?? null,
        canHeatStyle: r.can_be_heat_styled === true,
        blendsWithCurlTypes: r.blends_with_curl_types ?? [],
        colorMatch: matchedColor ? { color: matchedColor, quality: best } : null,
        packs: typeof packs === "number" ? packs : null,
        shedRating: r.shed_rating,
        features: [],
      },
      {
        styleName: input.styleName,
        hairPreference: input.hairPreference,
        curlType: input.curlType,
        colorFamily: family,
        lengthLabel: bucket.label,
        isWigInstall: wigInstall,
      }
    );
    return {
      id: r.id,
      brand_account_id: r.brand_id,
      brand_name: r.fake_hair_brand_accounts!.company_name,
      product_name: r.product_name,
      hair_type: r.hair_type,
      hair_preference: r.hair_preference,
      price_per_pack_usd: r.price_per_pack_usd,
      can_be_heat_styled: r.can_be_heat_styled === true,
      product_url: productUrl(r)!,
      packs_recommended: typeof packs === "number" ? packs : null,
      packs_length_label: typeof packs === "number" ? bucket.label : null,
      is_featured: tier === "featured",
      placement_type: "catalog_match",
      color_matched: colorMatched,
      matched_color: matchedColor,
      score,
      shed_rating: r.shed_rating,
      fit_score: fit.score,
      fit_label: fit.label,
      reasons: fit.reasons,
      is_sample: false,
      _tierRank: tier === "featured" ? 1 : 0,
    };
  });

  // Ordering. Featured sellers sort first WITHIN the matched pool, but a
  // color match outranks tier whenever we know the shopper's hair color, so
  // a featured seller with no color match still ranks below a standard seller
  // with one ("featured surfaces on top only when matched"). When hair color
  // is unknown nobody can color-match, so tier is simply the first key. Then
  // score desc, then shed_rating asc (lower is better; unrated last).
  const colorKnown = family !== null;
  scored.sort((a, b) => {
    if (colorKnown && a.color_matched !== b.color_matched) return a.color_matched ? -1 : 1;
    if (a._tierRank !== b._tierRank) return b._tierRank - a._tierRank;
    if (a.score !== b.score) return b.score - a.score;
    return (a.shed_rating ?? 99) - (b.shed_rating ?? 99);
  });

  return scored.slice(0, input.limit ?? 4).map((m) => {
    const rest: Partial<typeof m> = { ...m };
    delete rest._tierRank;
    return rest as FakeHairMatch;
  });
}
