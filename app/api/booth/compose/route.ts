import { NextResponse } from "next/server";
import { claimLinkDays } from "@/lib/booth/config";
import { bad, idempotent, loadActiveSession, readJson, requireKiosk, siteUrl } from "@/lib/booth/server";
import { getBoothStore } from "@/lib/booth/store";

// Creates the read-only result link that goes in the strip's QR code and
// on the output screen. It opens only this guest's strip and look, and
// can't link the session to any account (only the emailed link can).
export async function POST(req: Request) {
  const gate = requireKiosk();
  if (gate instanceof NextResponse) return gate;
  const body = await readJson<{ sessionId?: string }>(req);
  const session = await loadActiveSession(body?.sessionId, gate.kioskId);
  if (!session) return bad("session_not_found", 404);

  return idempotent(req, `compose:${session.id}`, async () => {
    const expires = new Date(Date.now() + claimLinkDays() * 86400_000).toISOString();
    const token = await getBoothStore().createClaim(session.id, expires, "view");
    return { body: { viewUrl: `${siteUrl(req)}/booth/r/${token}` } };
  });
}
