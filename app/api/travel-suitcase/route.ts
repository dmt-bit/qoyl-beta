import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import type { TravelKitProduct } from "@/lib/travelKitGenerator";
import type { CartItem } from "@/lib/styleCart";

// Converts a travel kit product into a CartItem so the suitcase
// reuses the existing /cart/[id] ShowerShelfCart checkout flow.
function travelProductToCartItem(item: TravelKitProduct): CartItem {
  const sellerUrl = item.isBrandProduct && item.brandProductUrl
    ? item.brandProductUrl
    : `/store?q=${encodeURIComponent([item.name, item.brand].filter(Boolean).join(" "))}`;

  return {
    product_id: item.catalogProductId,
    product_name: item.name,
    product_type: "product",
    seller_type: "brand_direct",
    seller_url: sellerUrl,
    affiliate_url: null,
    price_estimate: null,
    compat_score: item.score > 0 ? Math.round(item.score) : null,
    quantity: 1,
    status: "pending",
    image_url: item.image_url ?? null,
    secondary_category_labels: [item.categoryLabel],
  };
}

type Body = {
  user_id?: string | null;
  travel_kit_id?: string;
  products?: TravelKitProduct[];
};

export async function POST(request: Request) {
  const body: Body = await request.json();
  const { user_id, travel_kit_id, products } = body;

  if (!travel_kit_id || !products || products.length === 0) {
    return NextResponse.json(
      { error: "travel_kit_id and products are required." },
      { status: 400 }
    );
  }

  const admin = getSupabaseAdmin();
  const items: CartItem[] = products.map(travelProductToCartItem);

  const { data, error } = await admin
    .from("style_cart")
    .insert({
      user_id: user_id ?? null,
      // Reuse the style_match_id column to store the travel kit's id,
      // since it's just a foreign-key reference used for display.
      style_match_id: travel_kit_id,
      items,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("[travel-suitcase] insert error:", error);
    return NextResponse.json({ error: "Failed to create suitcase cart." }, { status: 500 });
  }

  return NextResponse.json({ id: data.id });
}
