import { NextResponse } from "next/server";
import { boothFlags } from "@/lib/booth/config";
import { getMemoryStoreIfActive, hashToken } from "@/lib/booth/store";
import { notFound } from "@/lib/booth/server";

export const dynamic = "force-dynamic";

// Dev-only stand-in for Supabase signed URLs when the in-memory store is
// active. 404s whenever the real store is in use.
export async function GET(req: Request) {
  const mem = getMemoryStoreIfActive();
  if (!boothFlags.enabled() || !mem) return notFound();
  const u = new URL(req.url);
  const p = u.searchParams.get("p") ?? "";
  const e = Number(u.searchParams.get("e"));
  const s = u.searchParams.get("s") ?? "";
  if (!p || !e || e < Date.now()) return notFound();
  if (s !== hashToken(`${p}.${e}.${process.env.BOOTH_KIOSK_SECRET ?? "dev"}`)) return notFound();
  const m = mem.getMediaBytes(p);
  if (!m) return notFound();
  return new NextResponse(new Uint8Array(m.bytes), {
    headers: { "content-type": m.contentType, "cache-control": "private, no-store" },
  });
}
