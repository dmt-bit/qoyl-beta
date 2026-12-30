import { NextResponse } from "next/server";
import { sweepExpiredPhotos } from "@/lib/booth/storage";

// Daily. Deletes booth photos and try-on results older than 24 hours, and
// clears their paths. Also called in small batches whenever a new booth
// session starts, so a busy event cleans up sooner than the daily run.
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  }
  let total = 0;
  for (let i = 0; i < 10; i++) {
    const n = await sweepExpiredPhotos(200);
    total += n;
    if (n < 200) break;
  }
  return NextResponse.json({ ok: true, cleaned: total });
}
