import { NextResponse } from "next/server";
import { requireKiosk } from "@/lib/booth/server";
import { getBoothStore } from "@/lib/booth/store";
import { styleMatchesHairType } from "@/lib/booth/validate";

export const dynamic = "force-dynamic";

// Picture-card grid for the style step, filtered by hair type. Images are
// requested at ~600px (brief §2: don't ship full-size originals).
function resized(url: string | null): string | null {
  if (!url) return null;
  if (url.includes("images.pexels.com")) {
    const u = new URL(url);
    u.searchParams.set("auto", "compress");
    u.searchParams.set("cs", "tinysrgb");
    u.searchParams.set("w", "600");
    return u.toString();
  }
  if (url.includes("res.cloudinary.com") && url.includes("/upload/")) {
    return url.replace("/upload/", "/upload/w_600,c_limit,f_auto,q_auto/");
  }
  return url;
}

export async function GET(req: Request) {
  const gate = requireKiosk();
  if (gate instanceof NextResponse) return gate;
  const curl = new URL(req.url).searchParams.get("curl") ?? "not_sure";
  const all = await getBoothStore().listStyles();
  const styles = all
    .filter((s) => styleMatchesHairType(s.hairTypes, curl))
    .slice(0, 24)
    .map((s) => ({ ...s, imageUrl: resized(s.imageUrl) }));
  return NextResponse.json({ styles });
}
