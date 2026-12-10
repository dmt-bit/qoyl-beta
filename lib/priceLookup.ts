// Finds the full-size retail price of a catalogue product by searching the
// web, and only accepts a result that passes strict checks. A wrong price is
// worse than a missing one (checkout charges it), so anything doubtful comes
// back as "not found" and the product stays unpriced.
//
// Used by the nightly cron (app/api/cron/product-prices) and by
// scripts/price-backfill.ts. Needs ANTHROPIC_API_KEY, and web search enabled
// for the Anthropic organization.

import type { SupabaseClient } from "@supabase/supabase-js";

export type PriceLookupInput = {
  brand: string;
  name: string;
  size?: string | null;
  brandDomain?: string | null;
};

export type PriceResult = {
  priceUsd: number;
  size: string | null;
  source: string; // retailer key, e.g. "sephora", or "brand_direct"
  url: string;
  confidence: "high" | "medium" | "low";
};

export type LookupOutcome =
  | { ok: true; result: PriceResult }
  | { ok: false; reason: string };

const MODEL = process.env.PRICE_LOOKUP_MODEL || "claude-sonnet-5-5";

// Retailers whose listed price we trust. Amazon is left out on purpose:
// third-party sellers make its prices unreliable.
export const RETAILER_DOMAINS: Record<string, string> = {
  sephora: "sephora.com",
  ulta: "ulta.com",
  target: "target.com",
  walmart: "walmart.com",
  walgreens: "walgreens.com",
  cvs: "cvs.com",
};

export const MIN_PRICE_USD = 2;
export const MAX_PRICE_USD = 250;

function hostOf(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return null;
    return u.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

function hostMatches(host: string, domain: string): boolean {
  const d = domain.toLowerCase().replace(/^www\./, "");
  return host === d || host.endsWith("." + d);
}

// Pure check of the model's JSON answer. Exported so it can be tested without
// a network call.
export function validatePriceAnswer(raw: unknown, brandDomain?: string | null): LookupOutcome {
  if (!raw || typeof raw !== "object") return { ok: false, reason: "no JSON answer" };
  const a = raw as Record<string, unknown>;
  if (a.found !== true) return { ok: false, reason: typeof a.note === "string" && a.note ? a.note : "not found" };

  const price = typeof a.price_usd === "number" ? a.price_usd : Number(a.price_usd);
  if (!Number.isFinite(price)) return { ok: false, reason: "price is not a number" };
  if (price < MIN_PRICE_USD || price > MAX_PRICE_USD) return { ok: false, reason: `price $${price} outside plausible range` };

  const confidence = a.confidence === "high" || a.confidence === "medium" || a.confidence === "low" ? a.confidence : "low";

  const url = typeof a.url === "string" ? a.url : "";
  const host = hostOf(url);
  if (!host) return { ok: false, reason: "no https source url" };

  let source: string | null = null;
  for (const [key, domain] of Object.entries(RETAILER_DOMAINS)) {
    if (hostMatches(host, domain)) { source = key; break; }
  }
  if (!source && brandDomain && hostMatches(host, brandDomain)) source = "brand_direct";
  if (!source) return { ok: false, reason: `source ${host} is not an approved retailer` };

  const size = typeof a.size === "string" && a.size.trim() ? a.size.trim().slice(0, 40) : null;
  return { ok: true, result: { priceUsd: Math.round(price * 100) / 100, size, source, url, confidence } };
}

// The answer is the last JSON object in the model's final text.
export function extractJson(text: string): unknown {
  const matches = text.match(/\{[^{}]*\}/g);
  if (!matches) return null;
  for (let i = matches.length - 1; i >= 0; i--) {
    try { return JSON.parse(matches[i]); } catch { /* try the previous one */ }
  }
  return null;
}

function buildPrompt(input: PriceLookupInput): string {
  const sizeHint = input.size ? ` Catalogue size: ${input.size}.` : "";
  const domains = [...Object.values(RETAILER_DOMAINS), input.brandDomain].filter(Boolean).join(", ");
  return `Find the current regular price of this hair care product at one retailer.

Brand: ${input.brand}
Product: ${input.name}${sizeHint}

Rules:
- Use only these sites: ${domains}. Prefer sephora.com, ulta.com or target.com.
- Report the FULL-SIZE single-item regular price. Not a mini, travel size, duo, set, bundle or refill.
- If the page shows a sale price, report the regular (non-sale) price. If you cannot tell, report the listed price and say so in note.
- The page must be for exactly this product. A different scent, line or formula is "not found".
- Never guess or estimate. If you did not read the price on the product page, answer found false.
- Use the exact page URL you read the price from.

Reply with only one JSON object and nothing else:
{"found": true, "price_usd": 24.00, "size": "8 oz", "url": "https://...", "confidence": "high", "note": ""}
confidence is "high" only when the product, size and price are all clearly on that page. If not found: {"found": false, "note": "why"}`;
}

type ContentBlock = { type: string; text?: string; [k: string]: unknown };

export async function lookupRetailPrice(input: PriceLookupInput): Promise<LookupOutcome> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return { ok: false, reason: "ANTHROPIC_API_KEY is not set" };

  const allowed = [...Object.values(RETAILER_DOMAINS), ...(input.brandDomain ? [input.brandDomain] : [])];
  const messages: { role: string; content: unknown }[] = [
    { role: "user", content: [{ type: "text", text: buildPrompt(input) }] },
  ];

  for (let turn = 0; turn < 3; turn++) {
    let res: Response;
    try {
      res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 1024,
          tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 3, allowed_domains: allowed }],
          messages,
        }),
      });
    } catch (err) {
      return { ok: false, reason: `network error: ${err instanceof Error ? err.message : String(err)}` };
    }
    if (!res.ok) {
      const body = (await res.text()).slice(0, 200);
      return { ok: false, reason: `anthropic ${res.status}: ${body}` };
    }
    const data = (await res.json()) as { content?: ContentBlock[]; stop_reason?: string };
    const content = data.content ?? [];

    if (data.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content });
      continue;
    }
    const text = content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("\n");
    return validatePriceAnswer(extractJson(text), input.brandDomain);
  }
  return { ok: false, reason: "lookup did not finish" };
}

// ---- Database side ---------------------------------------------------------

export type CatalogRow = {
  id: string;
  name: string;
  size: string | null;
  catalog_brands: { name: string; website_domain: string | null } | { name: string; website_domain: string | null }[] | null;
};

export function brandOf(row: CatalogRow): { name: string; domain: string | null } {
  const b = Array.isArray(row.catalog_brands) ? row.catalog_brands[0] : row.catalog_brands;
  return { name: b?.name ?? "", domain: b?.website_domain ?? null };
}

export const PRICE_SELECT = "id, name, size, catalog_brands(name, website_domain)";

// Which products to look at next: never-checked unpriced products first, then
// unpriced ones whose last attempt is over two weeks old. Returns at most
// `limit` rows. Priced products are not re-checked here (a failed re-check
// could not be recorded honestly); scripts/apply-catalog-prices.mjs --audit
// lists the ones over 90 days old.
export async function nextProductsToPrice(admin: SupabaseClient, limit: number): Promise<CatalogRow[]> {
  const out: CatalogRow[] = [];
  const day = 24 * 3600 * 1000;

  const fresh = await admin.from("catalog_products").select(PRICE_SELECT)
    .eq("is_active", true).is("price_usd", null).is("price_checked_at", null)
    .order("created_at", { ascending: true }).limit(limit);
  if (fresh.error) throw new Error(fresh.error.message);
  out.push(...((fresh.data ?? []) as unknown as CatalogRow[]));

  if (out.length < limit) {
    const retry = await admin.from("catalog_products").select(PRICE_SELECT)
      .eq("is_active", true).is("price_usd", null)
      .lt("price_checked_at", new Date(Date.now() - 14 * day).toISOString())
      .order("price_checked_at", { ascending: true }).limit(limit - out.length);
    if (retry.error) throw new Error(retry.error.message);
    out.push(...((retry.data ?? []) as unknown as CatalogRow[]));
  }

  return out;
}

// Writes an accepted price, or just stamps the attempt when nothing was found
// so the product is not retried every night. Only fills size when it is blank.
export async function recordPriceOutcome(
  admin: SupabaseClient,
  row: CatalogRow,
  outcome: LookupOutcome,
  minConfidence: "high" | "medium" = "high"
): Promise<"priced" | "not_found" | "low_confidence"> {
  const now = new Date().toISOString();
  if (outcome.ok && (outcome.result.confidence === "high" || (minConfidence === "medium" && outcome.result.confidence === "medium"))) {
    const update: Record<string, unknown> = {
      price_usd: outcome.result.priceUsd,
      price_source: outcome.result.source,
      price_url: outcome.result.url,
      price_checked_at: now,
    };
    if (!row.size && outcome.result.size) update.size = outcome.result.size;
    const { error } = await admin.from("catalog_products").update(update).eq("id", row.id);
    if (error) throw new Error(error.message);
    return "priced";
  }
  const { error } = await admin.from("catalog_products").update({ price_checked_at: now }).eq("id", row.id);
  if (error) throw new Error(error.message);
  return outcome.ok ? "low_confidence" : "not_found";
}
