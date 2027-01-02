import { NextResponse } from "next/server";
import { bad, requireKiosk, siteUrl } from "@/lib/booth/server";
import { getBoothStore } from "@/lib/booth/store";
import { resizedImage } from "@/lib/booth/sessionOps";

export const dynamic = "force-dynamic";

const INVITE_MINUTES = 15;

function mask(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return "";
  return `${user.slice(0, 2)}${"•".repeat(Math.max(1, user.length - 2))}@${domain}`;
}

// Street mode, on the photographer's paired phone or iPad.
// POST: a new one-time sign-up link for the next guest (shown as a QR).
export async function POST(req: Request) {
  const gate = requireKiosk();
  if (gate instanceof NextResponse) return gate;
  const expiresAt = new Date(Date.now() + INVITE_MINUTES * 60_000).toISOString();
  const { id, token } = await getBoothStore().createInvite(gate.kioskId, expiresAt);
  return NextResponse.json({ inviteId: id, joinUrl: `${siteUrl(req)}/booth/join/${token}`, expiresAt });
}

// GET ?id=: has the guest finished signing up on their phone yet?
export async function GET(req: Request) {
  const gate = requireKiosk();
  if (gate instanceof NextResponse) return gate;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const store = getBoothStore();
  const invite = id ? await store.getInvite(id) : null;
  if (!invite || invite.kioskId !== gate.kioskId) return bad("invite_not_found", 404);

  if (!invite.sessionId) {
    const expired = new Date(invite.expiresAt).getTime() < Date.now();
    return NextResponse.json({ status: expired ? "expired" : "waiting" });
  }
  const session = await store.getSession(invite.sessionId);
  if (!session || session.status === "deleted" || session.status === "cancelled")
    return NextResponse.json({ status: "expired" });
  const style = (await store.listStyles()).find((s) => s.id === session.chosenStyleId) ?? null;
  return NextResponse.json({
    status: "joined",
    sessionId: session.id,
    style: style ? { ...style, imageUrl: resizedImage(style.imageUrl) } : null,
    maskedEmail: mask(session.email),
  });
}
