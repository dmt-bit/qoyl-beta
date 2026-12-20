import { NextResponse } from "next/server";
import { boothFlags, boothPublicConfig } from "@/lib/booth/config";
import { bad, idempotent, readJson, requireKiosk } from "@/lib/booth/server";
import { getBoothStore } from "@/lib/booth/store";
import { isValidEmail, normalizeEmail, sanitizeConsent } from "@/lib/booth/validate";
import consentContent from "@/content/booth/consent.v0-DRAFT.json";
import type { ConsentInput } from "@/lib/booth/types";

// Creates the session together with its consent record. Nothing about the
// guest is stored before this call, so declining leaves no trace.
//
// Body: { email, consent: ConsentInput }
export async function POST(req: Request) {
  const gate = requireKiosk();
  if (gate instanceof NextResponse) return gate;
  const body = await readJson<{ email?: string; consent?: ConsentInput }>(req);
  if (!body?.email || !isValidEmail(body.email)) return bad("invalid_email");
  if (!body.consent) return bad("consent_required");

  const cfg = boothPublicConfig();
  const checked = sanitizeConsent(body.consent, {
    photoToStyleMatchEnabled: boothFlags.photoToStyleMatch(),
    hostSharingEnabled: !!cfg.hostName,
  });
  if (!checked.ok) return bad(checked.error);

  return idempotent(req, "session", async () => {
    const store = getBoothStore();
    const email = normalizeEmail(body.email!);
    const existing = await store.findAccountByEmail(email);
    // An email that already has an account is never linked at the kiosk.
    // The session waits for the guest to click the emailed claim link.
    const pendingClaim = !!existing.userId;
    const session = await store.createSession({
      kioskId: gate.kioskId,
      eventId: null,
      email,
      profileId: null,
      pendingClaim,
      mode: cfg.mode,
      status: "consented",
      chosenStyleId: null,
      chosenStyleName: null,
      intake: null,
      expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    });
    await store.saveConsent(session.id, checked.consent, consentContent.version);
    // The response never says whether the email has an account.
    return { body: { sessionId: session.id } };
  });
}
