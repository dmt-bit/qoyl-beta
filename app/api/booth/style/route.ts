import { NextResponse } from "next/server";
import { bad, loadActiveSession, readJson, requireKiosk } from "@/lib/booth/server";
import { getBoothStore } from "@/lib/booth/store";

// One hairstyle per strip.
export async function POST(req: Request) {
  const gate = requireKiosk();
  if (gate instanceof NextResponse) return gate;
  const body = await readJson<{ sessionId?: string; styleId?: string }>(req);
  const session = await loadActiveSession(body?.sessionId, gate.kioskId);
  if (!session) return bad("session_not_found", 404);
  const store = getBoothStore();
  const style = (await store.listStyles()).find((s) => s.id === body?.styleId);
  if (!style) return bad("unknown_style");
  await store.updateSession(session.id, {
    chosenStyleId: style.id,
    chosenStyleName: style.name,
    status: "style_chosen",
  });
  return NextResponse.json({ ok: true });
}
