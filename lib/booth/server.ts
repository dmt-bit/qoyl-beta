// Shared server helpers for /api/booth/*: feature gate, kiosk pairing
// cookie, staff PIN check, idempotency. Server-only.

import { createHmac, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { boothFlags } from "./config";
import { getBoothStore } from "./store";

export const KIOSK_COOKIE = "qoyl_booth_kiosk";

function secret(): string {
  const s = process.env.BOOTH_KIOSK_SECRET;
  if (s && s.length >= 32) return s;
  // A weak dev secret is only acceptable with the in-memory store.
  if (boothFlags.memoryStore()) return "dev-only-booth-secret-not-for-real-use";
  throw new Error("BOOTH_KIOSK_SECRET (32+ chars) must be set.");
}

function sign(value: string): string {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function kioskCookieValue(kioskId: string): string {
  return `${kioskId}.${sign(kioskId)}`;
}

export function readKioskId(): string | null {
  const raw = cookies().get(KIOSK_COOKIE)?.value;
  if (!raw) return null;
  const i = raw.lastIndexOf(".");
  if (i <= 0) return null;
  const id = raw.slice(0, i);
  return safeEqual(raw.slice(i + 1), sign(id)) ? id : null;
}

export function checkStaffPin(pin: unknown): boolean {
  const expected = process.env.BOOTH_STAFF_PIN || (boothFlags.memoryStore() ? "0000" : "");
  if (!expected || typeof pin !== "string") return false;
  return safeEqual(pin, expected);
}

export const notFound = () => NextResponse.json({ error: "not_found" }, { status: 404 });
export const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Gate for kiosk endpoints: feature flag on + a paired kiosk. */
export function requireKiosk(): { kioskId: string } | NextResponse {
  if (!boothFlags.enabled()) return notFound();
  const kioskId = readKioskId();
  if (!kioskId) return bad("kiosk_not_paired", 401);
  return { kioskId };
}

/**
 * Runs `fn` once per Idempotency-Key. A repeated request (double tap,
 * network retry, offline re-sync) gets the first response back.
 */
export async function idempotent(
  req: Request,
  scope: string,
  fn: () => Promise<{ body: unknown; status?: number }>
): Promise<NextResponse> {
  const key = req.headers.get("idempotency-key");
  if (!key || key.length < 8 || key.length > 128) return bad("idempotency_key_required");
  const fullKey = `${scope}:${key}`;
  const store = getBoothStore();
  const prior = await store.getIdempotent(fullKey);
  if (prior !== undefined) {
    const p = prior as { body: unknown; status: number };
    return NextResponse.json(p.body, { status: p.status, headers: { "idempotent-replay": "true" } });
  }
  const { body, status = 200 } = await fn();
  // Only successful results are remembered; errors can be retried.
  if (status < 400) await store.putIdempotent(fullKey, { body, status });
  return NextResponse.json(body, { status });
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}

/** Loads a session owned by this kiosk that is still in progress. */
export async function loadActiveSession(sessionId: unknown, kioskId: string) {
  if (typeof sessionId !== "string") return null;
  const s = await getBoothStore().getSession(sessionId);
  if (!s || s.kioskId !== kioskId) return null;
  if (["declined", "cancelled", "deleted"].includes(s.status)) return null;
  if (new Date(s.expiresAt).getTime() < Date.now()) return null;
  return s;
}

export function siteUrl(req: Request): string {
  return process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin;
}
