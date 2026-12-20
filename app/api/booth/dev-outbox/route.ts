import { NextResponse } from "next/server";
import { boothFlags } from "@/lib/booth/config";
import { memoryDb, getMemoryStoreIfActive } from "@/lib/booth/store";
import { notFound } from "@/lib/booth/server";

export const dynamic = "force-dynamic";

// Dev-only preview of emails the booth would have sent (in-memory store
// only; 404s with the real store). ?html=1 renders the latest email.
export async function GET(req: Request) {
  if (!boothFlags.enabled() || !getMemoryStoreIfActive() || process.env.NODE_ENV === "production") return notFound();
  const outbox = memoryDb().outbox;
  if (new URL(req.url).searchParams.get("html")) {
    const last = outbox[outbox.length - 1];
    return new NextResponse(last?.html ?? "<p>No emails yet.</p>", { headers: { "content-type": "text/html" } });
  }
  return NextResponse.json({
    outbox: outbox.map((o) => ({ id: o.id, sessionId: o.sessionId, to: o.to, subject: o.subject, kind: o.kind, createdAt: o.createdAt, text: o.text })),
  });
}
