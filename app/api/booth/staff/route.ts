import { NextResponse } from "next/server";
import { getPaymentProvider } from "@/lib/booth/providers";
import { bad, checkStaffPin, readJson, requireKiosk } from "@/lib/booth/server";
import { getBoothStore } from "@/lib/booth/store";

// Staff panel actions. Every call needs the PIN.
//   status  { sessionId }  -> status, payment, jobs (no guest email shown)
//   refund  { sessionId }  -> refund + cancel
//   delete  { sessionId }  -> purge frames, strips, consent, outbox, links
export async function POST(req: Request) {
  const gate = requireKiosk();
  if (gate instanceof NextResponse) return gate;
  const body = await readJson<{ pin?: string; action?: string; sessionId?: string }>(req);
  if (!checkStaffPin(body?.pin)) return bad("wrong_pin", 403);
  const store = getBoothStore();

  if (body?.action === "verify") return NextResponse.json({ ok: true });

  if (typeof body?.sessionId !== "string") return bad("session_id_required");
  const session = await store.getSession(body.sessionId);
  if (!session) return bad("session_not_found", 404);

  switch (body.action) {
    case "status": {
      const [payment, jobs, media] = await Promise.all([
        store.getPayment(session.id),
        store.listJobs(session.id),
        store.listMedia(session.id),
      ]);
      return NextResponse.json({
        status: session.status,
        mode: session.mode,
        payment: payment ? { status: payment.status, amountCents: payment.amountCents } : null,
        jobs: jobs.map((j) => ({ kind: j.kind, status: j.status })),
        mediaCount: media.length,
      });
    }
    case "refund": {
      const payment = await store.getPayment(session.id);
      if (payment?.status === "succeeded" && payment.externalRef) {
        const r = await getPaymentProvider().refund(payment.externalRef);
        if (!r.ok) return bad("refund_failed", 502);
        await store.savePayment({ ...payment, status: "refunded" });
      }
      await store.updateSession(session.id, { status: "cancelled" });
      return NextResponse.json({ ok: true });
    }
    case "delete": {
      const r = await store.deleteSession(session.id);
      return NextResponse.json({ ok: true, ...r });
    }
    default:
      return bad("unknown_action");
  }
}
