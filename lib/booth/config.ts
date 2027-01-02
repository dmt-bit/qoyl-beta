// Photo booth configuration and feature flags.
//
// Every flag defaults OFF. Anything the brief marks [PLACEHOLDER] or OPEN
// DECISION is a setting here rather than a hard-coded answer.
//
// Server-only values (no NEXT_PUBLIC_ prefix) never reach the kiosk bundle;
// the kiosk gets the public subset from GET /api/booth/config.

function flag(name: string): boolean {
  return (process.env[name] ?? "").toLowerCase() === "true";
}

function int(name: string, fallback: number): number {
  const n = parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export type PaymentMode = "PAID" | "FREE";
export type Orientation = "portrait" | "landscape";

export interface BoothPublicConfig {
  mode: PaymentMode;
  priceCents: number;
  orientation: Orientation;
  /** [PLACEHOLDER] seconds of no touches before the session is wiped. */
  inactivitySeconds: number;
  /** [PLACEHOLDER: confirm shots per strip] */
  shotsPerStrip: number;
  /** OPEN DECISION: retakes allowed per shot. */
  retakesPerShot: number;
  countdownSeconds: number;
  /** [PLACEHOLDER] strip size. Default is a classic 2x6 in strip. */
  strip: { widthIn: number; heightIn: number; dpi: number };
  frameTemplate: string;
  /** Event edition text, e.g. "[EVENT] · [VENUE] · [DATE]". Empty in pop-up mode. */
  eventLine: string;
  /** Host/event name for consent (c). Empty hides (c) (pop-up mode). */
  hostName: string;
  photoToStyleMatch: boolean;
  /** True when each shot comes back in the chosen hairstyle (BOOTH_TRYON=fal or simulated). */
  liveTryOn: boolean;
  /**
   * "2up": two strips side by side on one sheet (4x6 for 2x6 strips), cut by
   * the printer (DNP) or by hand (SELPHY). "strip": one strip-sized page.
   */
  printLayout: "2up" | "strip";
}

export const boothFlags = {
  /** Master switch. /booth and /api/booth/* 404 when off. */
  enabled: () => flag("BOOTH_ENABLED"),
  /** Consent (a2) + generating Style Match from the photo. Brief §7.7. */
  photoToStyleMatch: () => flag("BOOTH_PHOTO_TO_STYLE_MATCH"),
  /** Real email sends. Off = emails go to the booth_outbox table only. */
  sendEmails: () => flag("BOOTH_SEND_EMAILS"),
  /** Real charges. Off = Stripe test mode / free mode only. */
  paymentsLive: () => flag("BOOTH_PAYMENTS_LIVE"),
  /** Booth-only service worker (precache + offline queue). */
  offlineServiceWorker: () => flag("BOOTH_OFFLINE_SW"),
  /** Use the in-memory store instead of Supabase (local dev / tests). */
  memoryStore: () =>
    flag("BOOTH_MEMORY_STORE") ||
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY,
};

export function boothPublicConfig(): BoothPublicConfig {
  const mode: PaymentMode = process.env.BOOTH_MODE === "PAID" ? "PAID" : "FREE";
  return {
    mode,
    priceCents: int("BOOTH_PRICE_CENTS", 500),
    orientation: process.env.BOOTH_ORIENTATION === "landscape" ? "landscape" : "portrait",
    inactivitySeconds: int("BOOTH_INACTIVITY_SECONDS", 90),
    shotsPerStrip: int("BOOTH_SHOTS_PER_STRIP", 4),
    retakesPerShot: parseInt(process.env.BOOTH_RETAKES_PER_SHOT ?? "1", 10) || 0,
    countdownSeconds: int("BOOTH_COUNTDOWN_SECONDS", 3),
    strip: {
      widthIn: Number(process.env.BOOTH_STRIP_WIDTH_IN) || 2,
      heightIn: Number(process.env.BOOTH_STRIP_HEIGHT_IN) || 6,
      dpi: int("BOOTH_STRIP_DPI", 300),
    },
    frameTemplate: process.env.BOOTH_FRAME_TEMPLATE || "signature",
    eventLine: process.env.BOOTH_EVENT_LINE || "",
    hostName: process.env.BOOTH_HOST_NAME || "",
    photoToStyleMatch: boothFlags.photoToStyleMatch(),
    liveTryOn: process.env.BOOTH_TRYON === "fal" || process.env.BOOTH_TRYON === "simulated",
    printLayout: process.env.BOOTH_PRINT_LAYOUT === "strip" ? "strip" : "2up",
  };
}

/** Media retention: [PLACEHOLDER] days before booth photos are purged. */
export const mediaRetentionDays = () => int("BOOTH_MEDIA_RETENTION_DAYS", 30);
/** Claim links expire after this many days. */
export const claimLinkDays = () => int("BOOTH_CLAIM_LINK_DAYS", 30);
