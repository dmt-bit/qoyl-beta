import { NextResponse } from "next/server";
import { requireKiosk } from "@/lib/booth/server";
import { getBoothStore } from "@/lib/booth/store";
import { styleMatchesHairType } from "@/lib/booth/validate";
import { resizedImage } from "@/lib/booth/sessionOps";

export const dynamic = "force-dynamic";

// Picture-card grid for the style step, filtered by hair type, at ~600px.
export async function GET(req: Request) {
  const gate = requireKiosk();
  if (gate instanceof NextResponse) return gate;
  const curl = new URL(req.url).searchParams.get("curl") ?? "not_sure";
  const all = await getBoothStore().listStyles();
  const styles = all
    .filter((s) => styleMatchesHairType(s.hairTypes, curl))
    .slice(0, 24)
    .map((s) => ({ ...s, imageUrl: resizedImage(s.imageUrl) }));
  return NextResponse.json({ styles });
}
