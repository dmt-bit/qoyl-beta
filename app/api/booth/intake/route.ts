import { NextResponse } from "next/server";
import { bad, idempotent, loadActiveSession, readJson, requireKiosk } from "@/lib/booth/server";
import { applyIntake } from "@/lib/booth/sessionOps";
import { isValidIntake } from "@/lib/booth/validate";
import type { Intake } from "@/lib/booth/types";

// Saves the 3-4 tap intake (see applyIntake for how profiles are linked).
export async function POST(req: Request) {
  const gate = requireKiosk();
  if (gate instanceof NextResponse) return gate;
  const body = await readJson<{ sessionId?: string; intake?: unknown }>(req);
  if (!isValidIntake(body?.intake)) return bad("invalid_intake");
  const session = await loadActiveSession(body?.sessionId, gate.kioskId);
  if (!session) return bad("session_not_found", 404);

  return idempotent(req, `intake:${session.id}`, async () => {
    await applyIntake(session, body!.intake as Intake);
    return { body: { ok: true } };
  });
}
