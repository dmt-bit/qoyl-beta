import { NextResponse } from "next/server";
import { boothFlags } from "@/lib/booth/config";
import { bad, notFound } from "@/lib/booth/server";
import { resizedImage } from "@/lib/booth/sessionOps";
import { getBoothStore } from "@/lib/booth/store";
import { styleMatchesHairType } from "@/lib/booth/validate";

export const dynamic = "force-dynamic";

// Style cards for the guest's own phone. Needs a live sign-up link.
export async function GET(req: Request) {
  if (!boothFlags.enabled()) return notFound();
  const u = new URL(req.url);
  const token = u.searchParams.get("token") ?? "";
  const invite = token ? await getBoothStore().findInviteByToken(token) : null;
  if (!invite || invite.sessionId || new Date(invite.expiresAt).getTime() < Date.now()) return bad("link_expired", 410);
  const curl = u.searchParams.get("curl") ?? "not_sure";
  const styles = (await getBoothStore().listStyles())
    .filter((s) => styleMatchesHairType(s.hairTypes, curl))
    .slice(0, 24)
    .map((s) => ({ id: s.id, name: s.name, imageUrl: resizedImage(s.imageUrl) }));
  return NextResponse.json({ styles });
}
