import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { isAuthorizedAdmin } from "@/lib/adminAuth";

// POST /api/admin/seed-hair-catalogue
// One-shot seed that populates fake_hair_products + brand_catalog_products
// with placeholder entries so a full style-match checkout works today.
// Protected by x-admin-password header (same as other admin routes).
// Safe to run multiple times — all inserts use ON CONFLICT DO NOTHING.

export async function POST(request: Request) {
  if (!isAuthorizedAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const admin = getSupabaseAdmin();
  const results: Record<string, number> = {};

  // ── 1. Fake-hair brand account ─────────────────────────────────────────────
  // fake_hair_brand_accounts mirrors the shape in fakeHairMatcher.ts:
  // company_name, tier, status columns are what the matcher reads.
  const { data: brandRows, error: brandErr } = await admin
    .from("fake_hair_brand_accounts")
    .upsert(
      { company_name: "Qoyl Catalogue", tier: "featured", status: "active" },
      { onConflict: "company_name", ignoreDuplicates: true }
    )
    .select("id");

  if (brandErr) {
    return NextResponse.json({ error: `brand_account: ${brandErr.message}` }, { status: 500 });
  }

  const brandId = brandRows?.[0]?.id;
  if (!brandId) {
    // Already exists — look it up
    const { data: existing } = await admin
      .from("fake_hair_brand_accounts")
      .select("id")
      .eq("company_name", "Qoyl Catalogue")
      .single();
    if (!existing?.id) {
      return NextResponse.json({ error: "Could not create or find fake_hair brand account." }, { status: 500 });
    }
    results.brand_already_existed = 1;
  }

  const fhBrandId = brandId ?? (await admin
    .from("fake_hair_brand_accounts")
    .select("id")
    .eq("company_name", "Qoyl Catalogue")
    .single()
    .then(r => r.data?.id));

  if (!fhBrandId) {
    return NextResponse.json({ error: "Could not resolve fake_hair brand id." }, { status: 500 });
  }

  // ── 2. fake_hair_products ──────────────────────────────────────────────────
  // Covers every style category the matcher queries for (box_braids,
  // knotless_braids, locs, wigs, crochet, etc.) plus "all-styles" wildcard.
  // Hair types: human, synthetic, heat_resistant_synthetic
  // Colors cover the families in hairColorFamily(): black, dark_brown, brown,
  // blonde, red, auburn, gray.

  const ALL = ["all-styles"];
  const BRAID_STYLES = ["box-braids", "box_braids", "knotless-braids", "knotless_braids", "cornrows", "goddess-braids", "goddess_braids", "fulani-braids", "fulani_braids", "feed-in-braids", "feed_in_braids", ...ALL];
  const CROCHET_STYLES = ["crochet", "crochet-braids", "crochet_braids", "faux-locs", "faux_locs", "butterfly-locs", "butterfly_locs", "passion-twist", "passion_twist", "water-wave-crochet", ...ALL];
  const LOC_STYLES = ["locs", "dreadlocks", "sisterlocks", "starter-locs", "starter_locs", "loc-extensions", "loc_extensions", ...ALL];
  const WIG_STYLES = ["wig", "wigs", "lace-front-wig", "lace_front_wig", "full-lace-wig", "u-part-wig", "headband-wig", "closure-wig", ...ALL];
  const WEAVE_STYLES = ["weave", "sew-in", "sew_in", "half-up-weave", "quick-weave", "quick_weave", "clip-in", "clip_in", "tape-in", "tape_in", ...ALL];
  const COLOR_STYLES = [...ALL];

  const fakeHairProducts = [
    // ── Braiding Hair ──────────────────────────────────────────────────────────
    {
      brand_id: fhBrandId,
      product_name: "Xpressions Braiding Hair – 1B/Natural Black",
      hair_type: "synthetic",
      hair_preference: "synthetic",
      compatible_styles: BRAID_STYLES,
      blends_with_curl_types: ["3c", "4a", "4b", "4c"],
      available_colors: ["natural black", "1b", "off black"],
      price_per_pack_usd: 8.99,
      packs_needed_by_length: { shoulder: 5, bra_strap: 7, waist: 9, hip: 10 },
      can_be_heat_styled: false,
      product_url: "/store/checkout",
      in_stock: true,
      shed_rating: 2,
    },
    {
      brand_id: fhBrandId,
      product_name: "Xpressions Braiding Hair – Dark Brown",
      hair_type: "synthetic",
      hair_preference: "synthetic",
      compatible_styles: BRAID_STYLES,
      blends_with_curl_types: ["3a", "3b", "3c", "4a"],
      available_colors: ["dark brown", "2", "off black brown"],
      price_per_pack_usd: 8.99,
      packs_needed_by_length: { shoulder: 5, bra_strap: 7, waist: 9, hip: 10 },
      can_be_heat_styled: false,
      product_url: "/store/checkout",
      in_stock: true,
      shed_rating: 2,
    },
    {
      brand_id: fhBrandId,
      product_name: "Marley Braid Hair – Natural Black",
      hair_type: "synthetic",
      hair_preference: "synthetic",
      compatible_styles: ["marley-twists", "marley_twists", "havana-twists", "havana_twists", "sister-locs", ...ALL],
      blends_with_curl_types: ["4a", "4b", "4c"],
      available_colors: ["natural black", "1b", "dark brown"],
      price_per_pack_usd: 9.99,
      packs_needed_by_length: { shoulder: 4, bra_strap: 6, waist: 8, hip: 9 },
      can_be_heat_styled: true,
      product_url: "/store/checkout",
      in_stock: true,
      shed_rating: 1,
    },
    {
      brand_id: fhBrandId,
      product_name: "Jumbo Braiding Hair – Honey Blonde",
      hair_type: "synthetic",
      hair_preference: "synthetic",
      compatible_styles: BRAID_STYLES,
      blends_with_curl_types: ["3a", "3b"],
      available_colors: ["honey blonde", "27", "caramel", "golden brown"],
      price_per_pack_usd: 9.49,
      packs_needed_by_length: { shoulder: 5, bra_strap: 7, waist: 9, hip: 10 },
      can_be_heat_styled: false,
      product_url: "/store/checkout",
      in_stock: true,
      shed_rating: 2,
    },

    // ── Crochet / Locs ─────────────────────────────────────────────────────────
    {
      brand_id: fhBrandId,
      product_name: "Faux Locs Crochet Hair – Natural Black 24\"",
      hair_type: "heat_resistant_synthetic",
      hair_preference: "heat_resistant_synthetic",
      compatible_styles: CROCHET_STYLES,
      blends_with_curl_types: ["4a", "4b", "4c"],
      available_colors: ["natural black", "1b", "dark brown"],
      price_per_pack_usd: 14.99,
      packs_needed_by_length: { shoulder: 4, bra_strap: 5, waist: 6, hip: 7 },
      can_be_heat_styled: true,
      product_url: "/store/checkout",
      in_stock: true,
      shed_rating: 2,
    },
    {
      brand_id: fhBrandId,
      product_name: "Butterfly Locs Crochet Hair 18\" – Natural Black",
      hair_type: "heat_resistant_synthetic",
      hair_preference: "heat_resistant_synthetic",
      compatible_styles: CROCHET_STYLES,
      blends_with_curl_types: ["3c", "4a", "4b", "4c"],
      available_colors: ["natural black", "1b"],
      price_per_pack_usd: 12.99,
      packs_needed_by_length: { shoulder: 4, bra_strap: 5, waist: 6, hip: 7 },
      can_be_heat_styled: true,
      product_url: "/store/checkout",
      in_stock: true,
      shed_rating: 2,
    },
    {
      brand_id: fhBrandId,
      product_name: "Passion Twist Hair 18\" – Dark Brown",
      hair_type: "heat_resistant_synthetic",
      hair_preference: "heat_resistant_synthetic",
      compatible_styles: CROCHET_STYLES,
      blends_with_curl_types: ["3c", "4a", "4b"],
      available_colors: ["dark brown", "2", "auburn"],
      price_per_pack_usd: 13.99,
      packs_needed_by_length: { shoulder: 4, bra_strap: 5, waist: 6, hip: 7 },
      can_be_heat_styled: true,
      product_url: "/store/checkout",
      in_stock: true,
      shed_rating: 2,
    },

    // ── Loc Extensions ─────────────────────────────────────────────────────────
    {
      brand_id: fhBrandId,
      product_name: "Human Hair Loc Extensions – Natural Black",
      hair_type: "human",
      hair_preference: "human",
      compatible_styles: LOC_STYLES,
      blends_with_curl_types: ["4a", "4b", "4c"],
      available_colors: ["natural black", "1b", "off black"],
      price_per_pack_usd: 34.99,
      packs_needed_by_length: { shoulder: 3, bra_strap: 5, waist: 7, hip: 9 },
      can_be_heat_styled: true,
      product_url: "/store/checkout",
      in_stock: true,
      shed_rating: 1,
    },
    {
      brand_id: fhBrandId,
      product_name: "Synthetic Loc Extensions – Dark Brown",
      hair_type: "synthetic",
      hair_preference: "synthetic",
      compatible_styles: LOC_STYLES,
      blends_with_curl_types: ["3c", "4a", "4b", "4c"],
      available_colors: ["dark brown", "2", "brown"],
      price_per_pack_usd: 16.99,
      packs_needed_by_length: { shoulder: 3, bra_strap: 5, waist: 7, hip: 9 },
      can_be_heat_styled: false,
      product_url: "/store/checkout",
      in_stock: true,
      shed_rating: 2,
    },

    // ── Wigs ───────────────────────────────────────────────────────────────────
    {
      brand_id: fhBrandId,
      product_name: "Lace Front Wig – Natural Kinky Curly 18\" (1B)",
      hair_type: "human",
      hair_preference: "human",
      compatible_styles: WIG_STYLES,
      blends_with_curl_types: ["4a", "4b", "4c"],
      available_colors: ["natural black", "1b", "off black"],
      price_per_pack_usd: 119.99,
      packs_needed_by_length: { shoulder: 1, bra_strap: 1, waist: 1, hip: 1 },
      can_be_heat_styled: true,
      product_url: "/store/checkout",
      in_stock: true,
      shed_rating: 1,
    },
    {
      brand_id: fhBrandId,
      product_name: "Lace Front Wig – Loose Wave 20\" (Dark Brown)",
      hair_type: "human",
      hair_preference: "human",
      compatible_styles: WIG_STYLES,
      blends_with_curl_types: ["2c", "3a", "3b"],
      available_colors: ["dark brown", "2", "brown"],
      price_per_pack_usd: 134.99,
      packs_needed_by_length: { shoulder: 1, bra_strap: 1, waist: 1, hip: 1 },
      can_be_heat_styled: true,
      product_url: "/store/checkout",
      in_stock: true,
      shed_rating: 1,
    },
    {
      brand_id: fhBrandId,
      product_name: "HD Lace Front Wig – Bone Straight 22\" (Blonde)",
      hair_type: "human",
      hair_preference: "human",
      compatible_styles: WIG_STYLES,
      blends_with_curl_types: ["1", "2a", "2b"],
      available_colors: ["blonde", "613", "platinum blonde", "honey blonde"],
      price_per_pack_usd: 149.99,
      packs_needed_by_length: { shoulder: 1, bra_strap: 1, waist: 1, hip: 1 },
      can_be_heat_styled: true,
      product_url: "/store/checkout",
      in_stock: true,
      shed_rating: 1,
    },
    {
      brand_id: fhBrandId,
      product_name: "Synthetic Headband Wig – Afro Kinky (Natural Black)",
      hair_type: "synthetic",
      hair_preference: "synthetic",
      compatible_styles: WIG_STYLES,
      blends_with_curl_types: ["4a", "4b", "4c"],
      available_colors: ["natural black", "1b"],
      price_per_pack_usd: 34.99,
      packs_needed_by_length: { shoulder: 1, bra_strap: 1, waist: 1, hip: 1 },
      can_be_heat_styled: false,
      product_url: "/store/checkout",
      in_stock: true,
      shed_rating: 2,
    },

    // ── Weave / Extensions ─────────────────────────────────────────────────────
    {
      brand_id: fhBrandId,
      product_name: "Brazilian Body Wave Bundle – Natural Black (3 Bundles)",
      hair_type: "human",
      hair_preference: "human",
      compatible_styles: WEAVE_STYLES,
      blends_with_curl_types: ["2b", "2c", "3a"],
      available_colors: ["natural black", "1b", "off black"],
      price_per_pack_usd: 89.99,
      packs_needed_by_length: { shoulder: 1, bra_strap: 1, waist: 2, hip: 2 },
      can_be_heat_styled: true,
      product_url: "/store/checkout",
      in_stock: true,
      shed_rating: 1,
    },
    {
      brand_id: fhBrandId,
      product_name: "Kinky Straight Clip-In Extensions – Dark Brown",
      hair_type: "human",
      hair_preference: "human",
      compatible_styles: WEAVE_STYLES,
      blends_with_curl_types: ["3c", "4a"],
      available_colors: ["dark brown", "2", "brown"],
      price_per_pack_usd: 64.99,
      packs_needed_by_length: { shoulder: 1, bra_strap: 1, waist: 1, hip: 2 },
      can_be_heat_styled: true,
      product_url: "/store/checkout",
      in_stock: true,
      shed_rating: 1,
    },

    // ── Color products (generic, all styles) ───────────────────────────────────
    {
      brand_id: fhBrandId,
      product_name: "Hair Color Rinse – Auburn/Copper",
      hair_type: null,
      hair_preference: null,
      compatible_styles: COLOR_STYLES,
      blends_with_curl_types: [],
      available_colors: ["auburn", "copper", "copper red"],
      price_per_pack_usd: 12.99,
      packs_needed_by_length: { shoulder: 1, bra_strap: 1, waist: 1, hip: 1 },
      can_be_heat_styled: false,
      product_url: "/store/checkout",
      in_stock: true,
      shed_rating: null,
    },
    {
      brand_id: fhBrandId,
      product_name: "Deposit-Only Hair Dye – Honey Blonde",
      hair_type: null,
      hair_preference: null,
      compatible_styles: COLOR_STYLES,
      blends_with_curl_types: [],
      available_colors: ["honey blonde", "golden blonde", "caramel"],
      price_per_pack_usd: 14.99,
      packs_needed_by_length: { shoulder: 1, bra_strap: 1, waist: 2, hip: 2 },
      can_be_heat_styled: false,
      product_url: "/store/checkout",
      in_stock: true,
      shed_rating: null,
    },
    {
      brand_id: fhBrandId,
      product_name: "Henna Hair Color – Dark Brown",
      hair_type: null,
      hair_preference: null,
      compatible_styles: COLOR_STYLES,
      blends_with_curl_types: [],
      available_colors: ["dark brown", "brown", "medium brown"],
      price_per_pack_usd: 11.99,
      packs_needed_by_length: { shoulder: 1, bra_strap: 1, waist: 1, hip: 1 },
      can_be_heat_styled: false,
      product_url: "/store/checkout",
      in_stock: true,
      shed_rating: null,
    },
  ];

  const { error: fhErr, count: fhCount } = await admin
    .from("fake_hair_products")
    .upsert(fakeHairProducts, { onConflict: "brand_id,product_name", ignoreDuplicates: true, count: "exact" });

  if (fhErr) {
    return NextResponse.json({ error: `fake_hair_products: ${fhErr.message}` }, { status: 500 });
  }
  results.fake_hair_products = fhCount ?? fakeHairProducts.length;

  // ── 3. brand_catalog_products ──────────────────────────────────────────────
  // These are the tool/product items in the style match shopping list.
  // brand_accounts is a separate shared table — upsert a placeholder first.
  const { data: baRows, error: baErr } = await admin
    .from("brand_accounts")
    .upsert(
      {
        company_name: "Qoyl Catalogue",
        email: "catalogue@qoyl.live",
        subscription_tier: "featured",
        status: "active",
      },
      { onConflict: "email", ignoreDuplicates: true }
    )
    .select("id");

  if (baErr) {
    // brand_accounts may have different required columns — non-fatal, skip catalog products
    results.brand_accounts_error = baErr.message as unknown as number;
  } else {
    const baId = baRows?.[0]?.id ?? (await admin
      .from("brand_accounts")
      .select("id")
      .eq("email", "catalogue@qoyl.live")
      .single()
      .then(r => r.data?.id));

    if (baId) {
      const catalogProducts = [
        // Tools
        { brand_id: baId, name: "Denman Brush D3", category: "tool", price_usd: 14.99, product_url: "/store/checkout", is_featured: true, hair_type_category: "all" },
        { brand_id: baId, name: "Wide-Tooth Detangling Comb", category: "tool", price_usd: 8.99, product_url: "/store/checkout", is_featured: false, hair_type_category: "all" },
        { brand_id: baId, name: "Diffuser Attachment (Universal)", category: "tool", price_usd: 22.99, product_url: "/store/checkout", is_featured: true, hair_type_category: "curly" },
        { brand_id: baId, name: "Ionic Hair Dryer", category: "tool", price_usd: 39.99, product_url: "/store/checkout", is_featured: true, hair_type_category: "all" },
        { brand_id: baId, name: "Silk Satin Bonnet", category: "tool", price_usd: 12.99, product_url: "/store/checkout", is_featured: false, hair_type_category: "all" },
        { brand_id: baId, name: "Spray Bottle (Fine Mist)", category: "tool", price_usd: 5.99, product_url: "/store/checkout", is_featured: false, hair_type_category: "all" },
        { brand_id: baId, name: "Rattail Comb", category: "tool", price_usd: 4.99, product_url: "/store/checkout", is_featured: false, hair_type_category: "all" },
        { brand_id: baId, name: "Heat Protectant Spray", category: "product", price_usd: 13.99, product_url: "/store/checkout", is_featured: true, hair_type_category: "all" },
        // Products — hair care
        { brand_id: baId, name: "Curl Defining Cream", category: "product", price_usd: 14.99, product_url: "/store/checkout", is_featured: true, hair_type_category: "curly" },
        { brand_id: baId, name: "Flaxseed Curl Gel", category: "product", price_usd: 12.99, product_url: "/store/checkout", is_featured: false, hair_type_category: "curly" },
        { brand_id: baId, name: "Lightweight Leave-In Conditioner", category: "product", price_usd: 15.99, product_url: "/store/checkout", is_featured: true, hair_type_category: "all" },
        { brand_id: baId, name: "Deep Conditioning Mask", category: "product", price_usd: 18.99, product_url: "/store/checkout", is_featured: true, hair_type_category: "all" },
        { brand_id: baId, name: "Sulfate-Free Moisturizing Shampoo", category: "product", price_usd: 16.99, product_url: "/store/checkout", is_featured: false, hair_type_category: "all" },
        { brand_id: baId, name: "Co-Wash Cleansing Conditioner", category: "product", price_usd: 15.99, product_url: "/store/checkout", is_featured: false, hair_type_category: "curly" },
        { brand_id: baId, name: "Jamaican Black Castor Oil", category: "product", price_usd: 11.99, product_url: "/store/checkout", is_featured: true, hair_type_category: "all" },
        { brand_id: baId, name: "Hair Growth Serum", category: "product", price_usd: 19.99, product_url: "/store/checkout", is_featured: true, hair_type_category: "all" },
        { brand_id: baId, name: "Scalp Oil Treatment", category: "product", price_usd: 14.99, product_url: "/store/checkout", is_featured: false, hair_type_category: "all" },
        { brand_id: baId, name: "Moisturizing Edge Control", category: "product", price_usd: 8.99, product_url: "/store/checkout", is_featured: false, hair_type_category: "all" },
        { brand_id: baId, name: "Protein Treatment (Strengthening)", category: "product", price_usd: 17.99, product_url: "/store/checkout", is_featured: false, hair_type_category: "all" },
        { brand_id: baId, name: "Braid Spray Moisturizer", category: "product", price_usd: 10.99, product_url: "/store/checkout", is_featured: false, hair_type_category: "braided" },
      ];

      const { error: cpErr, count: cpCount } = await admin
        .from("brand_catalog_products")
        .upsert(catalogProducts, { onConflict: "brand_id,name", ignoreDuplicates: true, count: "exact" });

      if (cpErr) {
        results.brand_catalog_products_error = cpErr.message as unknown as number;
      } else {
        results.brand_catalog_products = cpCount ?? catalogProducts.length;
      }
    }
  }

  return NextResponse.json({
    ok: true,
    seeded: results,
    message: "Hair catalogue seed complete. Run once — safe to re-run (duplicates ignored).",
  });
}
