import { NextResponse } from "next/server";
import { boothFlags } from "@/lib/booth/config";
import { notFound } from "@/lib/booth/server";
import { getBoothStore } from "@/lib/booth/store";

// The guest pressed "Add this to my Qoyl account" on the page the emailed
// link opened. It's a POST from a button, not a GET, so email link
// scanners that pre-open links can't claim anything.
// Only "claim" links work here; the QR ("view") link never can.
export async function POST(req: Request) {
  if (!boothFlags.enabled()) return notFound();
  const form = await req.formData().catch(() => null);
  const token = String(form?.get("token") ?? "");
  const back = (q: string) =>
    NextResponse.redirect(new URL(`/booth/r/${encodeURIComponent(token)}?${q}`, req.url), 303);

  const store = getBoothStore();
  const claim = token ? await store.findClaim(token) : null;
  if (!claim || claim.purpose !== "claim" || new Date(claim.expiresAt).getTime() < Date.now())
    return back("claim=invalid");

  const session = await store.getSession(claim.sessionId);
  if (!session || session.status === "deleted") return back("claim=invalid");

  if (session.pendingClaim) {
    const account = await store.findAccountByEmail(session.email);
    if (account.profileId) {
      await store.updateSession(session.id, { profileId: account.profileId, pendingClaim: false });
    }
  }
  await store.markClaimed(token);
  return back("claim=done");
}
