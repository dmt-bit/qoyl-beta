import { timingSafeEqual } from "crypto";

// The kiosk sends BOOTH_SECRET_KEY in the x-booth-key header. Set the same
// value as an environment variable in Vercel and on the kiosk. Without the
// variable set, every booth route refuses, so a missing key never opens them.
export function isBoothAuthorized(request: Request): boolean {
  const expected = process.env.BOOTH_SECRET_KEY;
  const given = request.headers.get("x-booth-key");
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
