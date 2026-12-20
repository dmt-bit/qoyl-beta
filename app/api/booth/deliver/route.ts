import { NextResponse } from "next/server";
import { boothFlags, claimLinkDays } from "@/lib/booth/config";
import { deliveryEmail } from "@/lib/booth/email";
import { getEmailProvider, getTryOnProvider } from "@/lib/booth/providers";
import { bad, idempotent, loadActiveSession, readJson, requireKiosk, siteUrl } from "@/lib/booth/server";
import { getBoothStore } from "@/lib/booth/store";

// Finishes the session (after /compose made the QR link and the strip was
// uploaded):
//  - a "claim" link, emailed only, which can attach the session to an
//    existing account,
//  - the delivery email (outbox unless BOOTH_SEND_EMAILS is on),
//  - the Style Match job, only with consent (a2) AND the feature flag.
// Jobs are unique per session and kind, so retries send one email.
export async function POST(req: Request) {
  const gate = requireKiosk();
  if (gate instanceof NextResponse) return gate;
  const body = await readJson<{ sessionId?: string }>(req);
  const session = await loadActiveSession(body?.sessionId, gate.kioskId);
  if (!session) return bad("session_not_found", 404);

  return idempotent(req, `deliver:${session.id}`, async () => {
    const store = getBoothStore();
    const media = await store.listMedia(session.id);
    if (!media.some((m) => m.kind === "strip")) return { body: { error: "no_strip" }, status: 409 };

    const expires = new Date(Date.now() + claimLinkDays() * 86400_000).toISOString();
    const base = siteUrl(req);

    const job = await store.enqueueJob(session.id, "deliver_email");
    if (job.status !== "done") {
      const claimToken = await store.createClaim(session.id, expires, "claim");
      await getEmailProvider().send(
        deliveryEmail({
          sessionId: session.id,
          to: session.email,
          styleName: session.chosenStyleName,
          claimUrl: `${base}/booth/r/${claimToken}`,
          pendingClaim: session.pendingClaim,
          siteUrl: base,
        })
      );
      await store.setJobStatus(job.id, "done");
    }

    const consent = await store.getConsent(session.id);
    if (consent?.a2 && boothFlags.photoToStyleMatch() && session.chosenStyleId) {
      await store.enqueueJob(session.id, "style_match");
      await getTryOnProvider().submit(
        media.filter((m) => m.kind === "raw_frame").map((m) => m.path),
        session.chosenStyleId
      );
    }

    await store.updateSession(session.id, { status: "delivered", completedAt: new Date().toISOString() });
    return { body: { ok: true } };
  });
}
