import { NextResponse } from "next/server";
import { readJson, requireKiosk } from "@/lib/booth/server";
import { getBoothStore } from "@/lib/booth/store";

// Called on Done, Start over and inactivity timeout. A session that never
// reached delivery is marked cancelled; its photos expire on the normal
// schedule or can be deleted from the staff panel. The kiosk does its own
// local wipe (lib/booth/wipe.ts) whether or not this call succeeds.
export async function POST(req: Request) {
  const gate = requireKiosk();
  if (gate instanceof NextResponse) return gate;
  const body = await readJson<{ sessionId?: string }>(req);
  if (typeof body?.sessionId === "string") {
    const store = getBoothStore();
    const s = await store.getSession(body.sessionId);
    if (s && s.kioskId === gate.kioskId && s.status !== "delivered" && s.status !== "deleted")
      await store.updateSession(s.id, { status: "cancelled" });
  }
  return NextResponse.json({ ok: true });
}
