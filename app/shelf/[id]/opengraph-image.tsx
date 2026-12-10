import { ImageResponse } from "next/og";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export const alt = "A Qoyl shelfie";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const dynamic = "force-dynamic";

// The preview card people see when the shelf link is pasted into a chat or
// post. Text only: product photos can fail to load inside the image renderer.
export default async function Image({ params }: { params: { id: string } }) {
  const { data: cart } = await getSupabaseAdmin()
    .from("style_cart")
    .select("items")
    .eq("id", params.id)
    .maybeSingle();
  const items = Array.isArray(cart?.items) ? (cart!.items as { product_type?: string; shelf_source?: string }[]) : [];
  const count = items.filter((i) => i.product_type !== "tutorial" && i.shelf_source !== "suggestion").length;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%", height: "100%", display: "flex", flexDirection: "column",
          alignItems: "center", justifyContent: "center",
          background: "#F6ECE3", color: "#2A2420", position: "relative",
        }}
      >
        <div style={{ display: "flex", fontSize: 30, letterSpacing: 4, color: "#9A8466" }}>A QOYL SHELF</div>
        <div style={{ display: "flex", fontSize: 190, fontWeight: 700, marginTop: 8 }}>Shelfie</div>
        <div style={{ display: "flex", width: 360, height: 12, borderRadius: 8, background: "#C8A86A", marginTop: 4 }} />
        <div style={{ display: "flex", fontSize: 40, marginTop: 40, color: "#5C5047" }}>
          {count > 0 ? `${count} products, each scored for their curls` : "Hair products, scored for their curls"}
        </div>
        <div style={{ display: "flex", position: "absolute", bottom: 0, left: 0, right: 0, height: 36, background: "#E3CBA6" }} />
      </div>
    ),
    { ...size }
  );
}
