import { NextResponse } from "next/server";
import { bad, idempotent, loadActiveSession, readJson, requireKiosk } from "@/lib/booth/server";
import { getBoothStore } from "@/lib/booth/store";
import { isValidIntake } from "@/lib/booth/validate";
import type { Intake } from "@/lib/booth/types";

const GOAL_TO_HAIR_GOALS: Record<Intake["goal"], string[]> = {
  definition: ["definition"],
  length: ["length retention"],
  volume: ["volume"],
  protective: ["protective styling"],
  sleek: ["smoothness"],
  something_new: [],
};

// Saves the 3-4 tap intake. New emails get a booth profile right away (no
// password, no sign-in at the kiosk). Emails with an existing account keep
// the intake on the session until the guest claims it.
export async function POST(req: Request) {
  const gate = requireKiosk();
  if (gate instanceof NextResponse) return gate;
  const body = await readJson<{ sessionId?: string; intake?: unknown }>(req);
  if (!isValidIntake(body?.intake)) return bad("invalid_intake");
  const session = await loadActiveSession(body?.sessionId, gate.kioskId);
  if (!session) return bad("session_not_found", 404);
  const intake = body!.intake as Intake;

  return idempotent(req, `intake:${session.id}`, async () => {
    const store = getBoothStore();
    let profileId = session.profileId;
    if (!session.pendingClaim && !profileId) {
      profileId = await store.createBoothProfile(session.email, {
        curl_type: intake.curlType,
        porosity: intake.porosity,
        hair_goals: GOAL_TO_HAIR_GOALS[intake.goal],
      });
    }
    await store.updateSession(session.id, { intake, profileId, status: "intake_done" });
    return { body: { ok: true } };
  });
}
