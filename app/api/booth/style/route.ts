import { NextResponse } from "next/server";
import { bad, loadActiveSession, readJson, requireKiosk } from "@/lib/booth/server";
import { applyStyle } from "@/lib/booth/sessionOps";

// One hairstyle per strip.
export async function POST(req: Request) {
  const gate = requireKiosk();
  if (gate instanceof NextResponse) return gate;
  const body = await readJson<{ sessionId?: string; styleId?: string }>(req);
  const session = await loadActiveSession(body?.sessionId, gate.kioskId);
  if (!session) return bad("session_not_found", 404);
  const style = await applyStyle(session.id, String(body?.styleId ?? ""));
  if (!style) return bad("unknown_style");
  return NextResponse.json({ ok: true });
}
