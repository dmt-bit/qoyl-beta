import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import type { CartItem } from "@/lib/styleCart";

// Returns the user's most recent travel suitcase cart (style_cart rows
// where style_match_id IS NOT NULL), joined with travel_kits for destination info.

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("user_id");
  if (!userId) {
    return NextResponse.json({ error: "user_id is required." }, { status: 400 });
  }

  const admin = getSupabaseAdmin();

  // Fetch the most recent suitcase cart
  const { data: cart, error: cartError } = await admin
    .from("style_cart")
    .select("id, items, style_match_id, created_at")
    .eq("user_id", userId)
    .not("style_match_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (cartError) {
    return NextResponse.json({ error: cartError.message }, { status: 500 });
  }

  if (!cart) {
    return NextResponse.json({ suitcase: null });
  }

  // Fetch linked travel kit for destination info
  const { data: kit } = await admin
    .from("travel_kits")
    .select("id, destination, departure_date, return_date, travel_month")
    .eq("id", cart.style_match_id as string)
    .maybeSingle();

  const items: CartItem[] = Array.isArray(cart.items) ? (cart.items as CartItem[]) : [];

  return NextResponse.json({
    suitcase: {
      cart_id: cart.id as string,
      travel_kit_id: cart.style_match_id as string,
      destination: (kit?.destination as string | null) ?? null,
      departure_date: (kit?.departure_date as string | null) ?? null,
      return_date: (kit?.return_date as string | null) ?? null,
      travel_month: (kit?.travel_month as string | null) ?? null,
      item_count: items.length,
      items,
    },
  });
}
