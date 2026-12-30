import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { sweepExpiredPhotos } from "@/lib/booth/storage";
import { brandOf, lookupRetailPrice, nextProductsToPrice, recordPriceOutcome } from "@/lib/priceLookup";

// Nightly cron: find a full-size retail price for catalog_products that have
// none, so new products added during the day are priced automatically.
//
// Vercel Cron calls this with the CRON_SECRET header (see vercel.json). Each
// run looks at a small batch to stay inside the 60s function limit. A price is
// only saved when the lookup is high confidence and comes from an approved
// retailer or the brand's own site (lib/priceLookup.ts). Anything else leaves
// the product unpriced and is retried after two weeks.

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const BATCH = 12;
const CONCURRENCY = 4;

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const auth = request.headers.get("authorization") ?? "";
    if (auth !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }
  }
  // Also runs the nightly photobooth cleanup here so it needs no cron of its
  // own: booth photos and try-on results older than 24 hours are deleted.
  try {
    await sweepExpiredPhotos(200);
  } catch (err) {
    console.error("[cron/product-prices] booth photo cleanup failed:", err);
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "ANTHROPIC_API_KEY not configured." }, { status: 503 });
  }

  const admin = getSupabaseAdmin();
  let rows;
  try {
    rows = await nextProductsToPrice(admin, BATCH);
  } catch (err) {
    // Most likely supabase/add_catalog_price_provenance.sql has not been run.
    return NextResponse.json({ error: err instanceof Error ? err.message : "query failed" }, { status: 500 });
  }

  const counts = { priced: 0, not_found: 0, low_confidence: 0, errors: 0 };
  for (let i = 0; i < rows.length; i += CONCURRENCY) {
    await Promise.all(
      rows.slice(i, i + CONCURRENCY).map(async (row) => {
        try {
          const brand = brandOf(row);
          const outcome = await lookupRetailPrice({ brand: brand.name, name: row.name, size: row.size, brandDomain: brand.domain });
          if (!outcome.ok && /^(anthropic|network|ANTHROPIC)/.test(outcome.reason)) {
            // Service problem, not a product problem: do not stamp the attempt.
            counts.errors++;
            console.error(`[product-prices] ${row.name}: ${outcome.reason}`);
            return;
          }
          counts[await recordPriceOutcome(admin, row, outcome)]++;
        } catch (err) {
          counts.errors++;
          console.error(`[product-prices] ${row.name}:`, err);
        }
      })
    );
  }

  return NextResponse.json({ checked: rows.length, ...counts });
}
