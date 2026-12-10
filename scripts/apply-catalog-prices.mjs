// Audits and updates catalog_products.price_usd from a CSV of checked prices.
//
// price_usd is the FULL-SIZE retail price. Every row carries its source
// (sephora, ulta, target, brand_direct, ...) and the day it was checked, so a
// price is never a bare number. A minis set price is not a product price.
//
// Usage (keys come from your own shell, they are never passed through chat):
//   NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
//     node scripts/apply-catalog-prices.mjs --audit
//         Reports how many products have no price, odd prices, and the stale ones.
//   ... node scripts/apply-catalog-prices.mjs prices.csv
//         Dry run: shows old -> new for every row and writes nothing.
//   ... node scripts/apply-catalog-prices.mjs prices.csv --apply
//         Writes the matched rows.
//
// CSV columns: id (optional), brand, name, size (optional, display only),
// price_usd, source, url (optional). A row matches by id when given, otherwise
// by exact brand + name after lowercasing and stripping accents and
// punctuation. A name that matches no product, or more than one, is reported
// and skipped, never guessed.
//
// Run supabase/add_catalog_price_provenance.sql first.

import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const audit = args.includes("--audit");
const file = args.find((a) => !a.startsWith("--"));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your shell.");
  process.exit(1);
}
if (!audit && !file) {
  console.error("Usage: node scripts/apply-catalog-prices.mjs --audit | <prices.csv> [--apply]");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

const norm = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); if (row.some((x) => x.trim() !== "")) rows.push(row); }
  const head = rows.shift().map((h) => h.trim().toLowerCase());
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}

async function loadCatalogue() {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("catalog_products")
      .select("id, name, size, price_usd, price_source, price_checked_at, catalog_brands(name), categories(slug)")
      .range(from, from + 999);
    if (error) { console.error(error.message); process.exit(1); }
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

const brandOf = (p) => (Array.isArray(p.catalog_brands) ? p.catalog_brands[0]?.name : p.catalog_brands?.name) ?? "";
const catOf = (p) => (Array.isArray(p.categories) ? p.categories[0]?.slug : p.categories?.slug) ?? "none";

const catalogue = await loadCatalogue();

if (audit) {
  const missing = catalogue.filter((p) => p.price_usd == null);
  const odd = catalogue.filter((p) => p.price_usd != null && (p.price_usd < 2 || p.price_usd > 150));
  const unsourced = catalogue.filter((p) => p.price_usd != null && !p.price_source);
  const cutoff = Date.now() - 90 * 24 * 3600 * 1000;
  const stale = catalogue.filter((p) => p.price_usd != null && p.price_checked_at && new Date(p.price_checked_at).getTime() < cutoff);
  console.log(`Products: ${catalogue.length}`);
  console.log(`No price: ${missing.length}`);
  console.log(`Price but no source recorded: ${unsourced.length}`);
  console.log(`Price checked over 90 days ago: ${stale.length}`);
  console.log(`Price under $2 or over $150: ${odd.length}`);
  const byCat = {};
  for (const p of missing) byCat[catOf(p)] = (byCat[catOf(p)] ?? 0) + 1;
  console.log("\nMissing by category:");
  for (const [c, n] of Object.entries(byCat).sort((a, b) => b[1] - a[1])) console.log(`  ${c}: ${n}`);
  if (odd.length) {
    console.log("\nOdd prices:");
    for (const p of odd) console.log(`  $${p.price_usd}  ${brandOf(p)} ${p.name}`);
  }
  console.log("\nTo price the gaps, export them to a CSV with id, brand, name, size, price_usd, source, url.");
  process.exit(0);
}

const byId = new Map(catalogue.map((p) => [p.id, p]));
const byKey = new Map();
for (const p of catalogue) {
  const k = `${norm(brandOf(p))}|${norm(p.name)}`;
  byKey.set(k, [...(byKey.get(k) ?? []), p]);
}

const rows = parseCsv(readFileSync(file, "utf8"));
const plan = [], problems = [];
for (const [i, r] of rows.entries()) {
  const label = `row ${i + 2}: ${r.brand} ${r.name}`.trim();
  const price = Number(String(r.price_usd).replace(/[$,]/g, ""));
  if (!Number.isFinite(price) || price <= 0) { problems.push(`${label}: price_usd "${r.price_usd}" is not a positive number`); continue; }
  if (!r.source) { problems.push(`${label}: source is required`); continue; }
  let product = r.id ? byId.get(r.id) : undefined;
  if (!product) {
    const hits = byKey.get(`${norm(r.brand)}|${norm(r.name)}`) ?? [];
    if (hits.length === 0) { problems.push(`${label}: no catalogue product matches`); continue; }
    if (hits.length > 1) { problems.push(`${label}: matches ${hits.length} products, add the id column`); continue; }
    product = hits[0];
  }
  plan.push({ product, price, source: r.source.toLowerCase(), url: r.url || null, size: r.size });
}

console.log(apply ? "APPLYING\n" : "DRY RUN (nothing is written)\n");
for (const { product, price, source, size } of plan) {
  const old = product.price_usd;
  const delta = old != null && old > 0 ? Math.round(((price - old) / old) * 100) : null;
  const flag = delta != null && Math.abs(delta) >= 40 ? "  <-- big change, check it" : "";
  const sizeNote = size && product.size && norm(size) !== norm(product.size) ? `  (catalogue size "${product.size}", price is for "${size}")` : "";
  console.log(`${brandOf(product)} ${product.name}: ${old == null ? "none" : "$" + old} -> $${price.toFixed(2)} [${source}]${delta != null ? ` ${delta >= 0 ? "+" : ""}${delta}%` : ""}${flag}${sizeNote}`);
}
if (problems.length) {
  console.log("\nSkipped:");
  for (const p of problems) console.log(`  ${p}`);
}
console.log(`\n${plan.length} to update, ${problems.length} skipped.`);

if (apply) {
  const now = new Date().toISOString();
  let done = 0;
  for (const { product, price, source, url: link } of plan) {
    const { error } = await db
      .from("catalog_products")
      .update({ price_usd: price, price_source: source, price_url: link, price_checked_at: now })
      .eq("id", product.id);
    if (error) console.error(`  failed ${product.name}: ${error.message}`); else done++;
  }
  console.log(`Updated ${done} of ${plan.length}.`);
} else if (plan.length) {
  console.log("Re-run with --apply to write these.");
}
