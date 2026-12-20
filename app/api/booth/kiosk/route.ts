import { NextResponse } from "next/server";
import { boothFlags } from "@/lib/booth/config";
import { KIOSK_COOKIE, bad, checkStaffPin, kioskCookieValue, notFound, readJson } from "@/lib/booth/server";

// Pairs this device as a kiosk. Staff enter the PIN once per device; the
// cookie identifies the kiosk, never a guest, and survives guest resets.
export async function POST(req: Request) {
  if (!boothFlags.enabled()) return notFound();
  const body = await readJson<{ pin?: string; kioskName?: string }>(req);
  if (!checkStaffPin(body?.pin)) return bad("wrong_pin", 403);
  const name = (body?.kioskName ?? "booth-1").replace(/[^a-z0-9-]/gi, "").slice(0, 40) || "booth-1";
  const res = NextResponse.json({ ok: true, kioskId: name });
  res.cookies.set(KIOSK_COOKIE, kioskCookieValue(name), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
