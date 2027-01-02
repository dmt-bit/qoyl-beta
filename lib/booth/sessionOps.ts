// Steps shared by the kiosk and street mode, so both save the same way.
// Server-only.

import { getBoothStore } from "./store";
import type { BoothSession, BoothStyle, Intake } from "./types";

const GOAL_TO_HAIR_GOALS: Record<Intake["goal"], string[]> = {
  definition: ["definition"],
  length: ["length retention"],
  volume: ["volume"],
  protective: ["protective styling"],
  sleek: ["smoothness"],
  something_new: [],
};

/**
 * Saves the quick hair quiz. A new email gets a booth profile straight away
 * (no password, no sign-in). An email that already has an account keeps the
 * answers on the session until the guest claims it from their email.
 */
export async function applyIntake(session: BoothSession, intake: Intake): Promise<void> {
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
}

/** One hairstyle per strip. Returns the style, or null if it doesn't exist. */
export async function applyStyle(sessionId: string, styleId: string): Promise<BoothStyle | null> {
  const store = getBoothStore();
  const style = (await store.listStyles()).find((s) => s.id === styleId);
  if (!style) return null;
  await store.updateSession(sessionId, { chosenStyleId: style.id, chosenStyleName: style.name, status: "style_chosen" });
  return style;
}

/** Picture-card images at ~600px instead of full-size originals. */
export function resizedImage(url: string | null): string | null {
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
