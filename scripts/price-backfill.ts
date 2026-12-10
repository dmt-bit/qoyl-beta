// One-time backfill: finds a full-size retail price for every unpriced
// catalogue product, using the same lookup the nightly cron uses
// (lib/priceLookup.ts). After this, the cron keeps new products priced.
//
//   npm run price:backfill                  dry run: looks everything up, writes a
//                                           review CSV, changes nothing in the database
//   npm run price:backfill -- --limit 25    try a small batch first
//   npm run price:backfill -- --apply       saves high-confidence prices and records
//                                           the attempt for the rest
//
// Needs, in your own shell (never pasted into chat):
//   NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY
// Run supabase/add_catalog_price_provenance.sql first.
//
// Only prices read from sephora, ulta, target, walmart, walgreens, cvs or the
// brand's own site are accepted. Medium and low confidence results are listed
// in the CSV for you to check and are never saved by this script.

import { writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const flag = (name: string, fallback: number) => {
  const i = args.indexOf(name);
  return i >= 0 && Number(args[i + 1]) > 0 ? Number(args[i + 1]) : fallback;
};
const limit = flag("--limit", 2000);
const concurrency = flag("--concurrency", 5);

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

async function main() {
  for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY"]) {
    if (!process.env[k]) { console.error(`Set ${k} in your shell first.`); process.exit(1); }
  }
  const { getSupabaseAdmin } = await import("@/lib/supabaseAdmin");
  const { brandOf, lookupRetailPrice, nextProductsToPrice, recordPriceOutcome } = await import("@/lib/priceLookup");

  const admin = getSupabaseAdmin();
  const rows = (await nextProductsToPrice(admin, limit)).slice(0, limit);
  console.log(`${rows.length} products to price. ${apply ? "APPLYING high-confidence prices." : "DRY RUN, nothing is written."}\n`);

  const out: string[][] = [["id", "brand", "name", "status", "price_usd", "size", "source", "url", "confidence", "reason"]];
  const tally: Record<string, number> = {};
  let done = 0;

  async function work(row: (typeof rows)[number]) {
    const brand = brandOf(row);
    const outcome = await lookupRetailPrice({ brand: brand.name, name: row.name, size: row.size, brandDomain: brand.domain });
    let status: string;
    if (!outcome.ok && /^(anthropic|network|ANTHROPIC)/.test(outcome.reason)) {
      status = "error";
    } else if (apply) {
      status = await recordPriceOutcome(admin, row, outcome);
    } else if (outcome.ok) {
      status = outcome.result.confidence === "high" ? "would_price" : "low_confidence";
    } else {
      status = "not_found";
    }
    tally[status] = (tally[status] ?? 0) + 1;
    const r = outcome.ok ? outcome.result : null;
    out.push([row.id, brand.name, row.name, status, r ? String(r.priceUsd) : "", r?.size ?? "", r?.source ?? "", r?.url ?? "", r?.confidence ?? "", outcome.ok ? "" : outcome.reason]);
    done++;
    console.log(`[${done}/${rows.length}] ${status.padEnd(14)} ${brand.name} ${row.name}${r ? `  $${r.priceUsd} (${r.source})` : ""}`);
  }

  for (let i = 0; i < rows.length; i += concurrency) {
    await Promise.all(rows.slice(i, i + concurrency).map((r) => work(r).catch((e) => {
      tally.error = (tally.error ?? 0) + 1;
      console.error(`  failed ${r.name}: ${e instanceof Error ? e.message : e}`);
    })));
    // Save progress as we go so an interrupted run still leaves a review file.
    writeFileSync("price-backfill-review.csv", out.map((r) => r.map(csvCell).join(",")).join("\n") + "\n");
  }

  console.log("\nSummary:", tally);
  console.log("Review file: price-backfill-review.csv");
  if (!apply) console.log("Looks right? Run again with --apply to save the high-confidence prices.");
}

main().catch((e) => { console.error(e); process.exit(1); });
