import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import type { CartItem } from "@/lib/styleCart";

// Standalone shelf route — carts where style_match_id IS NULL.
// One shelf per user; upserted on first add.
// Passes user_id as a query param (GET) or body field (POST),
// consistent with the existing style-cart route pattern.

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("user_id");
  if (!userId) {
    return NextResponse.json({ error: "user_id is required." }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from("style_cart")
    .select("id, items")
    .eq("user_id", userId)
    .is("style_match_id", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let items: CartItem[] = (data?.items as CartItem[]) ?? [];

  // Backfill image_url for any items missing it by looking up catalog_products.
  // This fixes shelf items added before processed_image_url was preferred.
  const missingImageIds = items
    .filter((item) => !item.image_url && item.product_id)
    .map((item) => item.product_id as string);

  if (missingImageIds.length > 0) {
    const { data: productRows } = await admin
      .from("catalog_products")
      .select("id, processed_image_url, image_url")
      .in("id", missingImageIds);

    if (productRows && productRows.length > 0) {
      const imageMap = new Map(
        productRows.map((r) => [
          r.id as string,
          ((r.processed_image_url as string | null) ?? (r.image_url as string | null)) ?? null,
        ])
      );

      let didUpdate = false;
      items = items.map((item) => {
        if (!item.image_url && item.product_id && imageMap.has(item.product_id)) {
          const url = imageMap.get(item.product_id) ?? null;
          if (url) { didUpdate = true; return { ...item, image_url: url }; }
        }
        return item;
      });

      // Persist the enriched items so future loads are fast.
      if (didUpdate && data?.id) {
        await admin
          .from("style_cart")
          .update({ items })
          .eq("id", data.id);
      }
    }
  }

  return NextResponse.json({
    cart_id: data?.id ?? null,
    items,
  });
}

type AddBody = {
  user_id: string;
  catalog_product_id: string;
  product_name: string;
  image_url?: string | null;
  price_usd?: number | null;
  compat_score?: number | null;
  secondary_category_labels?: string[];
};

export async function POST(request: Request) {
  const body: AddBody = await request.json();
  const {
    user_id,
    catalog_product_id,
    product_name,
    image_url,
    price_usd,
    compat_score,
    secondary_category_labels,
  } = body;

  if (!user_id || !catalog_product_id || !product_name) {
    return NextResponse.json({ error: "user_id, catalog_product_id and product_name are required." }, { status: 400 });
  }

  const admin = getSupabaseAdmin();

  // Find or create the user's standalone shelf
  const { data: existing } = await admin
    .from("style_cart")
    .select("id, items")
    .eq("user_id", user_id)
    .is("style_match_id", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const currentItems: CartItem[] = (existing?.items as CartItem[]) ?? [];

  // Don't add duplicates
  if (currentItems.some((item) => item.product_id === catalog_product_id)) {
    return NextResponse.json({
      cart_id: existing!.id,
      items: currentItems,
      already_added: true,
    });
  }

  const newItem: CartItem = {
    product_id: catalog_product_id,
    product_name,
    product_type: "product",
    seller_type: "qoyl_seller",
    seller_url: "/store/checkout",
    affiliate_url: null,
    price_estimate: price_usd ?? null,
    compat_score: compat_score ?? null,
    quantity: 1,
    status: "pending",
    image_url: image_url ?? null,
    secondary_category_labels: secondary_category_labels ?? [],
    // Added by the person themselves: a re-seed never replaces it.
    shelf_source: "added",
  };

  const updatedItems = [...currentItems, newItem];

  if (existing) {
    await admin
      .from("style_cart")
      .update({ items: updatedItems })
      .eq("id", existing.id);
    return NextResponse.json({ cart_id: existing.id, items: updatedItems });
  }

  // Create a new standalone shelf
  const { data: created, error: createError } = await admin
    .from("style_cart")
    .insert({
      user_id,
      style_match_id: null,
      items: updatedItems,
      checkout_status: "draft",
    })
    .select("id")
    .single();

  if (createError || !created) {
    return NextResponse.json({ error: createError?.message ?? "Failed to create shelf." }, { status: 500 });
  }

  return NextResponse.json({ cart_id: created.id, items: updatedItems });
}

// ── DELETE — remove one item from the shelf ───────────────────────────────
export async function DELETE(request: Request) {
  const body = await request.json();
  const { user_id, product_id, product_name } = body as {
    user_id: string;
    product_id?: string | null;
    product_name?: string;
  };

  if (!user_id) {
    return NextResponse.json({ error: "user_id is required." }, { status: 400 });
  }

  const admin = getSupabaseAdmin();

  const { data: existing } = await admin
    .from("style_cart")
    .select("id, items")
    .eq("user_id", user_id)
    .is("style_match_id", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Shelf not found." }, { status: 404 });
  }

  const currentItems: CartItem[] = (existing.items as CartItem[]) ?? [];
  const updatedItems = currentItems.filter((item) => {
    if (product_id) return item.product_id !== product_id;
    return item.product_name !== product_name;
  });

  await admin
    .from("style_cart")
    .update({ items: updatedItems })
    .eq("id", existing.id);

  return NextResponse.json({ cart_id: existing.id, items: updatedItems });
}

// ── PATCH — update quantity for one item on the shelf ────────────────────
export async function PATCH(request: Request) {
  const body = await request.json();
  const { user_id, product_id, product_name, quantity } = body as {
    user_id: string;
    product_id?: string | null;
    product_name?: string;
    quantity: number;
  };

  if (!user_id || quantity == null) {
    return NextResponse.json({ error: "user_id and quantity are required." }, { status: 400 });
  }

  const admin = getSupabaseAdmin();

  const { data: existing } = await admin
    .from("style_cart")
    .select("id, items")
    .eq("user_id", user_id)
    .is("style_match_id", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Shelf not found." }, { status: 404 });
  }

  const currentItems: CartItem[] = (existing.items as CartItem[]) ?? [];
  const updatedItems = currentItems.map((item) => {
    const matches = product_id ? item.product_id === product_id : item.product_name === product_name;
    return matches ? { ...item, quantity } : item;
  });

  await admin
    .from("style_cart")
    .update({ items: updatedItems })
    .eq("id", existing.id);

  return NextResponse.json({ cart_id: existing.id, items: updatedItems });
}
