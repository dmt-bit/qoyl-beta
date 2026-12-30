import { randomInt } from "crypto";

// No 0/O/1/I/L so a code read aloud or typed from a strip is never misread.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** 8 characters from 31 symbols, about 8.5 x 10^11 combinations. Server-only. */
export function newShortCode(length = 8): string {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

/** Accepts what a person might type: any case, spaces or dashes. Returns null if it cannot be a code. */
export function normalizeShortCode(raw: string): string | null {
  const code = raw.toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== 8) return null;
  for (const ch of code) if (!ALPHABET.includes(ch)) return null;
  return code;
}
