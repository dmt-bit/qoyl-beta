import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { buildStyleShoppingList, type FakeHairCatalogMatch, type ScoredHairCareItem } from "@/lib/styleShoppingList";
import { buildCartItems, type CartItem } from "@/lib/styleCart";
import { matchFakeHairProducts } from "@/lib/fakeHairMatcher";
import type { HairAdditionPreference } from "@/lib/hairAdditionPreference";
import type { InstallType } from "@/lib/installTypes";
import { brandNameToDomain } from "@/lib/brandDomains";
import { applyInstallKit, fetchInstallKitData } from "@/lib/installKits";
import type { BoothColor, BoothHairKind, BoothLength, BoothLook } from "@/lib/boothLooks";

// Turns one person's booth look and color into a Style Match row and a saved
// cart, the same objects the website's Style Match makes, so /cart/<id>,
// checkout and the seller demand report all work unchanged. Server-only.

const PREFERENCE: Record<BoothHairKind, HairAdditionPreference> = {
  human: "human_hair_only",
  synthetic: "synthetic_only",
  heat_resistant_synthetic: "heat_resistant_synthetic",
};

const LENGTH_TEXT: Record<BoothLength, string> = {
  shoulder: "shoulder length",
  bra_strap: "bra-strap length",
  waist: "waist length",
  hip: "hip length",
};

// Care aimed at the picked shade. Matched by product name because the catalog
// has no "toning" or "color safe" category. The shape is exported so the
// keyword choice can be checked without a database.
export const COLOR_CARE_KEYWORDS: Record<Exclude<BoothColor["care"], "none">, string[]> = {
  toning: ["purple", "violet", "toning", "blonde", "silver", "no yellow", "blue malva", "color depositing"],
  color_safe: [
    "color safe", "color-safe", "color protect", "color treated", "color care", "for colored",
    "color extend", "colorlast", "color shield", "color endure", "color lock", "color preserve", "color vibrance",
  ],
};

const COLOR_CARE_REASON: Record<Exclude<BoothColor["care"], "none">, (label: string) => string> = {
  toning: (label) => `Keeps ${label.toLowerCase()} from turning brassy or yellow`,
  color_safe: (label) => `Gentle on color, helps ${label.toLowerCase()} last`,
};

export function colorNote(color: BoothColor, matchedColor: string | null | undefined): string | null {
  if (matchedColor) return null;
  return `${color.label} is not in stock yet for this style, so this is the closest match. Ask a stylist to color it, or check back soon.`;
}

async function findColorCare(color: BoothColor): Promise<ScoredHairCareItem | null> {
  if (color.care === "none") return null;
  const admin = getSupabaseAdmin();
  const ors = COLOR_CARE_KEYWORDS[color.care].map((k) => `name.ilike.%${k}%`).join(",");
  const { data } = await admin
    .from("catalog_products")
    .select("id, name, image_url, processed_image_url, price_usd, catalog_brands(name)")
    .or(ors)
    .limit(20);
  const rows = (data ?? []) as unknown as {
    id: string;
    name: string;
    image_url: string | null;
    processed_image_url: string | null;
    price_usd: number | null;
    catalog_brands: { name: string } | { name: string }[] | null;
  }[];
  if (rows.length === 0) return null;
  // Prefer a priced product with a photo so the card looks finished.
  const best = rows.slice().sort((a, b) => {
    const sa = (a.price_usd != null ? 2 : 0) + (a.processed_image_url || a.image_url ? 1 : 0);
    const sb = (b.price_usd != null ? 2 : 0) + (b.processed_image_url || b.image_url ? 1 : 0);
    return sb - sa;
  })[0];
  const brand = Array.isArray(best.catalog_brands) ? best.catalog_brands[0]?.name : best.catalog_brands?.name;
  const reason = COLOR_CARE_REASON[color.care](color.label);
  return {
    catalogProductId: best.id,
    name: best.name,
    brand: brand ?? "",
    brandDomain: brand ? brandNameToDomain(brand) : null,
    categoryLabel: color.care === "toning" ? "Toning care" : "Color-safe care",
    // High so it sorts into the cart's top picks, and hairCareReason so the
    // cart keeps it even when other products score higher.
    score: 98,
    matchReason: reason,
    hairCareReason: reason,
    image_url: best.processed_image_url ?? best.image_url ?? null,
    secondary_category_labels: [],
    price_usd: best.price_usd ?? null,
  };
}

export type BoothCartResult = { styleMatchId: string; cartId: string };

export async function createBoothCart(input: {
  userId: string;
  look: BoothLook;
  color: BoothColor | null;
}): Promise<BoothCartResult> {
  const { userId, look, color } = input;
  const admin = getSupabaseAdmin();
  const preference = PREFERENCE[look.hairKind];

  const { data: profile } = await admin
    .from("hair_profiles")
    .select("curl_type, natural_hair_color")
    .eq("user_id", userId)
    .maybeSingle();
  const curlType: string | null = profile?.curl_type ?? null;

  const detectedStyle = color ? `${look.name} in ${color.label}` : look.name;

  const { data: match, error: matchError } = await admin
    .from("style_matches")
    .insert({
      user_id: userId,
      input_type: "text",
      input_text: detectedStyle,
      detected_style: look.name,
      detected_details: { source: "booth", look_id: look.id, color_id: color?.id ?? null },
      match_mode: "quick",
      color_match: Boolean(color),
      involves_extensions: "yes",
      hair_addition_preference: preference,
      translated_for_hair_type: false,
    })
    .select("id")
    .single();
  if (matchError || !match) throw new Error(`style_matches insert failed: ${matchError?.message ?? "no row"}`);

  // Server-side hair matching: the website's default fetcher uses a relative
  // URL, so call the matcher directly. A picked color matches by exact code.
  const fakeHairFetcher = async (args: {
    styleName: string;
    preference: HairAdditionPreference | null;
    curlType: string | null;
    hairColor: string | null;
    hairLength: string | null;
    installType?: string | null;
  }): Promise<FakeHairCatalogMatch[]> => {
    const matches = await matchFakeHairProducts({
      styleName: args.styleName,
      hairPreference: args.preference,
      curlType: args.curlType,
      hairColor: args.hairColor,
      hairLength: args.hairLength,
      installType: (args.installType as InstallType | null) ?? null,
      targetColorCodes: color ? color.hairCodes : undefined,
    });
    return matches.map((m) => {
      if (m.is_sample) return { ...m, click_path: "" };
      const q = new URLSearchParams({ style_match_id: match.id, color_matched: String(m.color_matched) });
      if (m.matched_color) q.set("matched_color", m.matched_color);
      if (curlType) q.set("curl_type", curlType);
      q.set("hair_preference", preference);
      return { ...m, click_path: `/api/fake-hair-products/click/${m.id}?${q.toString()}` };
    });
  };

  const shoppingList = await buildStyleShoppingList({
    styleName: look.name,
    styleDescription: look.note,
    requiresFakeHair: true,
    fakeHairType: look.hairKind === "human" ? "human" : "synthetic",
    accessoriesVisible: look.accessories,
    userId,
    matchId: match.id,
    hairAdditionPreference: preference,
    translationProductsNeeded: look.careCategories,
    translationToolsNeeded: look.tools,
    curlType,
    heatRequired: look.heat,
    // The person's own natural color is only used when no color was picked.
    detectedColor: color ? null : profile?.natural_hair_color ?? null,
    naturalHairColor: profile?.natural_hair_color ?? null,
    hairLength: LENGTH_TEXT[look.length],
    installType: look.defaultInstall,
    // Booth colors are on the added hair, never dye for the person's own hair.
    includesColor: false,
    fakeHairFetcher,
  });

  if (color) {
    const care = await findColorCare(color);
    if (care) shoppingList.hairCare = [care, ...shoppingList.hairCare.filter((c) => c.catalogProductId !== care.catalogProductId)];
  }

  const priceByProductId = new Map<string, number>();
  for (const c of shoppingList.hairCare) if (c.price_usd != null) priceByProductId.set(c.catalogProductId, c.price_usd);

  const builtItems: CartItem[] = buildCartItems({
    shoppingList,
    tutorial: null,
    installType: look.defaultInstall,
    requiresFakeHair: true,
    priceByProductId,
  });

  // The look's default method decides the DIY kit; the person's hair type decides
  // the warning and type 4 notes. Skipped quietly if the kit tables do not exist yet.
  const items = applyInstallKit(builtItems, await fetchInstallKitData(admin), look.defaultInstall, curlType);

  if (color) {
    const hair = items.find((i) => i.product_type === "fake_hair");
    if (hair) hair.color_note = colorNote(color, hair.matched_color);
  }

  const { data: cart, error: cartError } = await admin
    .from("style_cart")
    .insert({ user_id: userId, style_match_id: match.id, items, checkout_status: "draft" })
    .select("id")
    .single();
  if (cartError || !cart) throw new Error(`style_cart insert failed: ${cartError?.message ?? "no row"}`);

  await admin.from("style_matches").update({ shopping_list: shoppingList }).eq("id", match.id);

  return { styleMatchId: match.id, cartId: cart.id };
}
