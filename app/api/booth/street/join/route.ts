import { NextResponse } from "next/server";
import { boothFlags } from "@/lib/booth/config";
import { bad, notFound, readJson } from "@/lib/booth/server";
import { applyIntake, applyStyle } from "@/lib/booth/sessionOps";
import { getBoothStore } from "@/lib/booth/store";
import { isValidEmail, isValidIntake, normalizeEmail, sanitizeConsent } from "@/lib/booth/validate";
import consentContent from "@/content/booth/consent.v0-DRAFT.json";
import type { ConsentInput, Intake } from "@/lib/booth/types";

export const dynamic = "force-dynamic";

// Street mode, on the GUEST's own phone, reached from the QR the
// photographer shows. The link works once, for a few minutes.
//
// GET ?token=: is the link still good?
// POST { token, email, consent, intake, styleId }: signs them up.
// Nothing about the guest is stored until this POST succeeds.

async function validInvite(token: unknown) {
  if (typeof token !== "string" || token.length < 16 || token.length > 64) return null;
  const invite = await getBoothStore().findInviteByToken(token);
  if (!invite || invite.sessionId || new Date(invite.expiresAt).getTime() < Date.now()) return null;
  return invite;
}

export async function GET(req: Request) {
  if (!boothFlags.enabled()) return notFound();
  const invite = await validInvite(new URL(req.url).searchParams.get("token"));
  return NextResponse.json({ valid: !!invite, photoToStyleMatch: boothFlags.photoToStyleMatch() });
}

export async function POST(req: Request) {
  if (!boothFlags.enabled()) return notFound();
  const body = await readJson<{ token?: string; email?: string; consent?: ConsentInput; intake?: unknown; styleId?: string }>(req);
  const invite = await validInvite(body?.token);
  if (!invite) return bad("link_expired", 410);
  if (!body?.email || !isValidEmail(body.email)) return bad("invalid_email");
  if (!isValidIntake(body.intake)) return bad("invalid_intake");
  if (!body.consent) return bad("consent_required");

  const checked = sanitizeConsent(body.consent, {
    photoToStyleMatchEnabled: boothFlags.photoToStyleMatch(),
    hostSharingEnabled: false,
    adultsOnlyWithSignature: true,
  });
  if (!checked.ok) return bad(checked.error);

  const store = getBoothStore();
  const style = (await store.listStyles()).find((s) => s.id === body.styleId);
  if (!style) return bad("unknown_style");

  const email = normalizeEmail(body.email);
  const existing = await store.findAccountByEmail(email);
  const session = await store.createSession({
    kioskId: invite.kioskId,
    eventId: null,
    email,
    profileId: null,
    pendingClaim: !!existing.userId,
    mode: "FREE", // street strips are free: a giveaway for social
    status: "consented",
    chosenStyleId: null,
    chosenStyleName: null,
    intake: null,
    expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
  });

  // Claim the invite before saving anything else, so a double submit
  // can't make two sessions.
  if (!(await store.completeInvite(invite.id, session.id))) {
    await store.deleteSession(session.id);
    return bad("link_expired", 410);
  }
  await store.saveConsent(session.id, checked.consent, consentContent.version);
  await applyIntake(session, body.intake as Intake);
  await applyStyle(session.id, style.id);
  return NextResponse.json({ ok: true, styleName: style.name });
}
