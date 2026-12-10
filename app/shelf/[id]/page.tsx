import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import type { CartItem } from "@/lib/styleCart";
import ShelfShareView from "@/components/ShelfShareView";

export const dynamic = "force-dynamic";

// /shelf/[id] is the public "shelfie" page behind the Share button in My
// Bathroom. Anyone with the link can see it, so it only shows what is on the
// shelf (photos, names, match scores) and nothing about the person.

async function loadShelf(id: string): Promise<CartItem[] | null> {
  const { data: cart } = await getSupabaseAdmin()
    .from("style_cart")
    .select("items")
    .eq("id", id)
    .maybeSingle();
  if (!cart) return null;
  const items = (Array.isArray(cart.items) ? cart.items : []) as CartItem[];
  // What the person actually uses: no tutorials, and not the "suggested" extras.
  return items.filter((i) => i.product_type !== "tutorial" && i.shelf_source !== "suggestion");
}

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  const items = await loadShelf(params.id);
  const n = items?.length ?? 0;
  const title = "Shelfie | Qoyl";
  const description =
    n > 0
      ? `${n} hair products, each one scored for one person's curls. See the shelf, then build yours on Qoyl.`
      : "A Qoyl shelf: hair products scored for one person's curls.";
  return {
    title,
    description,
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function ShelfSharePage({ params }: { params: { id: string } }) {
  const items = await loadShelf(params.id);
  if (!items) notFound();
  return <ShelfShareView items={items} />;
}
