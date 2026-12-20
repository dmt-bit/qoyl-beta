import { NextResponse } from "next/server";
import { boothPublicConfig } from "@/lib/booth/config";
import { getPaymentProvider } from "@/lib/booth/providers";
import { bad, idempotent, loadActiveSession, readJson, requireKiosk } from "@/lib/booth/server";
import { getBoothStore } from "@/lib/booth/store";

// Charges once per session, before shooting. Repeated taps are safe:
//  1. the kiosk sends one Idempotency-Key per pay attempt,
//  2. an already-paid session returns success without charging again,
//  3. the provider's own idempotency key is derived from the session id,
//     so even two racing requests map to one charge at the processor,
//  4. an in-process lock stops two requests running at once here.
// Free mode never calls the PaymentProvider.

const inFlight = new Set<string>();

export async function POST(req: Request) {
  const gate = requireKiosk();
  if (gate instanceof NextResponse) return gate;
  const body = await readJson<{ sessionId?: string; attempt?: number }>(req);
  const session = await loadActiveSession(body?.sessionId, gate.kioskId);
  if (!session) return bad("session_not_found", 404);
  if (session.mode === "FREE") return bad("free_mode_no_payment");

  return idempotent(req, `pay:${session.id}`, async () => {
    const store = getBoothStore();
    const prior = await store.getPayment(session.id);
    if (prior?.status === "succeeded") return { body: { status: "succeeded" } };
    if (inFlight.has(session.id)) return { body: { error: "payment_in_progress" }, status: 409 };
    inFlight.add(session.id);
    try {
      const amountCents = boothPublicConfig().priceCents;
      const attempt = Math.max(0, Math.min(20, Number(body?.attempt) || 0));
      const result = await getPaymentProvider().charge({
        sessionId: session.id,
        amountCents,
        idempotencyKey: `booth-${session.id}-${attempt}`,
      });
      await store.savePayment({
        sessionId: session.id,
        provider: result.provider,
        amountCents,
        status: result.status,
        externalRef: result.externalRef,
      });
      if (result.status === "succeeded") {
        await store.updateSession(session.id, { status: "paid" });
        return { body: { status: "succeeded" } };
      }
      // 402 is not cached by idempotent(), so the guest can retry.
      return { body: { status: result.status }, status: 402 };
    } finally {
      inFlight.delete(session.id);
    }
  });
}
