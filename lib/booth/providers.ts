// Swappable booth providers (brief §5): PaymentProvider, TryOnProvider,
// EmailProvider, StorageProvider. PrinterAdapter is client-side, in
// lib/booth/printer.ts. Each has a safe Phase 1 default; picking a real
// vendor means adding an implementation and changing the factory, never
// touching the kiosk UI.
//
// Server-only.

import { boothFlags } from "./config";
import { getBoothStore } from "./store";

// ── Payment ──────────────────────────────────────────────────────────────────

export interface ChargeRequest {
  sessionId: string;
  amountCents: number;
  idempotencyKey: string;
}
export interface ChargeResult {
  status: "succeeded" | "failed" | "pending";
  externalRef: string | null;
  provider: string;
}
export interface PaymentProvider {
  name: string;
  charge(req: ChargeRequest): Promise<ChargeResult>;
  refund(externalRef: string): Promise<{ ok: boolean }>;
}

/**
 * Simulated card reader for development and rehearsals. Never moves money.
 * OPEN DECISION: Square tap-to-pay vs Stripe Terminal; whichever is chosen
 * gets its own class here, used only when BOOTH_PAYMENTS_LIVE is on.
 */
class SimulatedReaderProvider implements PaymentProvider {
  name = "simulated";
  async charge(req: ChargeRequest): Promise<ChargeResult> {
    // A test amount of 1 cent simulates a decline, so the retry path can be rehearsed.
    if (req.amountCents === 1) return { status: "failed", externalRef: null, provider: this.name };
    return { status: "succeeded", externalRef: `sim_${req.idempotencyKey}`, provider: this.name };
  }
  async refund() {
    return { ok: true };
  }
}

export function getPaymentProvider(): PaymentProvider {
  if (boothFlags.paymentsLive()) {
    throw new Error("No live payment provider is configured (OPEN DECISION: Square vs Stripe).");
  }
  return new SimulatedReaderProvider();
}

// ── Try-on ───────────────────────────────────────────────────────────────────

export type TryOnStatus =
  | { status: "queued" | "running" }
  | { status: "done"; result: { kind: "reference"; styleId: string } | { kind: "frames"; paths: string[] } }
  | { status: "failed"; error: string };

export interface TryOnProvider {
  name: string;
  submit(photoPaths: string[], styleId: string): Promise<{ jobId: string }>;
  poll(jobId: string): Promise<TryOnStatus>;
}

/**
 * Phase 1: no image generation. The chosen look appears on the strip as a
 * reference card. Phase 2 adds a provider that wraps the fal.ai flow in
 * app/api/style-match/tryon, with photos deleted from the vendor after use.
 */
class ReferenceCardProvider implements TryOnProvider {
  name = "reference-card";
  async submit(_photos: string[], styleId: string) {
    return { jobId: `ref:${styleId}` };
  }
  async poll(jobId: string): Promise<TryOnStatus> {
    return { status: "done", result: { kind: "reference", styleId: jobId.slice(4) } };
  }
}

export function getTryOnProvider(): TryOnProvider {
  return new ReferenceCardProvider();
}

// ── Email ────────────────────────────────────────────────────────────────────

export interface BoothEmail {
  sessionId: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  kind: "delivery";
}
export interface EmailProvider {
  name: string;
  send(email: BoothEmail): Promise<{ id: string }>;
}

/** Default: writes the email to the outbox and sends nothing. */
class OutboxEmailProvider implements EmailProvider {
  name = "outbox";
  async send(email: BoothEmail) {
    const id = await getBoothStore().addOutbox(email);
    return { id };
  }
}

class ResendEmailProvider implements EmailProvider {
  name = "resend";
  async send(email: BoothEmail) {
    const { Resend } = await import("resend");
    const resend = new Resend(process.env.RESEND_API_KEY);
    const from = process.env.BOOTH_EMAIL_FROM || "Qoyl <hey@qoyl.live>";
    const { data, error } = await resend.emails.send({
      from,
      to: email.to,
      subject: email.subject,
      html: email.html,
      text: email.text,
    });
    if (error) throw new Error(error.message);
    await getBoothStore().addOutbox({ ...email, html: "[sent via Resend]", text: "" });
    return { id: data?.id ?? "" };
  }
}

export function getEmailProvider(): EmailProvider {
  return boothFlags.sendEmails() && process.env.RESEND_API_KEY
    ? new ResendEmailProvider()
    : new OutboxEmailProvider();
}
