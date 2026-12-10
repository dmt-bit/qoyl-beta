// Checks the rules that decide whether a looked-up price is saved.
// Run with:  npm run price:check   (no network, no database)

// Makes this file a module so its helper names do not clash with other scripts.
export {};

process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://localhost";

let failed = 0;
function check(label: string, ok: boolean, detail = "") {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${label}${ok ? "" : `  [${detail}]`}`);
  if (!ok) failed++;
}

async function main() {
  const { validatePriceAnswer, extractJson } = await import("@/lib/priceLookup");
  const good = { found: true, price_usd: 24, size: "8 oz", url: "https://www.sephora.com/product/x", confidence: "high" };

  const ok = validatePriceAnswer(good);
  check("a sephora price is accepted and tagged sephora", ok.ok && ok.result.source === "sephora" && ok.result.priceUsd === 24);
  check("ulta and target subdomains are accepted", validatePriceAnswer({ ...good, url: "https://www.target.com/p/x" }).ok && validatePriceAnswer({ ...good, url: "https://m.ulta.com/p/x" }).ok);
  check("amazon is rejected", !validatePriceAnswer({ ...good, url: "https://www.amazon.com/dp/B000" }).ok);
  check("a lookalike domain is rejected", !validatePriceAnswer({ ...good, url: "https://sephora.com.evil.example/x" }).ok);
  check("plain http is rejected", !validatePriceAnswer({ ...good, url: "http://www.sephora.com/x" }).ok);
  const brandOk = validatePriceAnswer({ ...good, url: "https://shop.briogeo.com/p" }, "briogeo.com");
  check("the brand's own site is accepted as brand_direct", brandOk.ok && brandOk.result.source === "brand_direct");
  check("the brand's own site is rejected when it is not that brand's domain", !validatePriceAnswer({ ...good, url: "https://shop.briogeo.com/p" }, "mielleorganics.com").ok);
  check("not found stays not found", !validatePriceAnswer({ found: false, note: "no page" }).ok);
  check("a price under $2 is rejected", !validatePriceAnswer({ ...good, price_usd: 0.99 }).ok);
  check("a price over $250 is rejected", !validatePriceAnswer({ ...good, price_usd: 999 }).ok);
  check("a non-numeric price is rejected", !validatePriceAnswer({ ...good, price_usd: "call us" }).ok);
  check("a price string like \"24.50\" is read as a number", (() => { const r = validatePriceAnswer({ ...good, price_usd: "24.50" }); return r.ok && r.result.priceUsd === 24.5; })());
  const med = validatePriceAnswer({ ...good, confidence: "maybe" });
  check("an unknown confidence is treated as low", med.ok && med.result.confidence === "low");
  check("nothing parsed is rejected", !validatePriceAnswer(null).ok);

  check("JSON is pulled out of surrounding text", (extractJson('Here it is: {"found": true, "price_usd": 9} thanks') as { price_usd: number }).price_usd === 9);
  check("the last JSON object wins", (extractJson('{"a":1} then {"found": false}') as { found: boolean }).found === false);
  check("text with no JSON gives null", extractJson("sorry, nothing") === null);

  console.log(failed ? `\n${failed} failed` : "\nall passed");
  if (failed) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
