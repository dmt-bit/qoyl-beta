// Checks the DIY install kit logic and that the SQL seed covers every install
// method. No database needed. Run with:  npm run kit:check
import { readFileSync } from "fs";

process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://localhost";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "placeholder";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "  ok  " : "  FAIL"} ${name}${!ok && detail ? ` (${detail})` : ""}`);
  if (!ok) failed++;
}

async function main() {
  const kits = await import("@/lib/installKits");
  const { INSTALL_TYPE_VALUES } = await import("@/lib/installTypes");
  const { resolvePrice, resolvePriceDetail } = await import("@/lib/itemPricing");
  type CartItem = import("@/lib/styleCart").CartItem;

  // ---- The SQL seed covers every method ----
  const sql = readFileSync("supabase/create_install_kits.sql", "utf8");
  const methodBlock = sql.split("insert into install_methods")[1]?.split("on conflict")[0] ?? "";
  const seededMethods = Array.from(methodBlock.matchAll(/^\s*\('([a-z_]+)', '([a-z_]+)'/gm)).map((m) => ({ type: m[1], kit: m[2] }));
  const kitBlock = sql.split("insert into install_kits")[1]?.split("on conflict")[0] ?? "";
  const seededKits = new Set(Array.from(kitBlock.matchAll(/^\s*\('([a-z_]+)'/gm)).map((m) => m[1]));
  const fitBlock = sql.split("insert into install_hair_fit")[1]?.split("on conflict")[0] ?? "";
  const fitRows = Array.from(fitBlock.matchAll(/^\s*\('([a-z_]+)', ([1-4]), '([a-z_]+)'/gm)).map((m) => ({ type: m[1], n: Number(m[2]), rating: m[3] }));

  const expected = INSTALL_TYPE_VALUES.filter((v) => v !== "diy_at_home");
  check("every install method has a seeded row", expected.every((t) => seededMethods.some((m) => m.type === t)), expected.filter((t) => !seededMethods.some((m) => m.type === t)).join(", "));
  check("every seeded method belongs to a seeded kit", seededMethods.every((m) => seededKits.has(m.kit)));
  check("9 kits seeded", seededKits.size === 9, String(seededKits.size));
  const offered = seededMethods.filter((m) => m.type !== "fusion_k_tips");
  check("every offered method has 4 fit ratings", offered.every((m) => [1, 2, 3, 4].every((n) => fitRows.some((f) => f.type === m.type && f.n === n))));
  check("fit ratings use known values", fitRows.every((f) => ["best", "works", "careful", "not_advised"].includes(f.rating)));
  check("type 4 is never rated not advised", fitRows.filter((f) => f.n === 4).every((f) => f.rating !== "not_advised"));
  check("crochet is not advised for type 1", fitRows.some((f) => f.type === "crochet" && f.n === 1 && f.rating === "not_advised"));
  check("SQL has no em dash", !sql.includes("\u2014"));

  // ---- Pure helpers ----
  check("hair type from 4c", kits.hairTypeNumber("4c") === 4);
  check("hair type from 1a", kits.hairTypeNumber("1a") === 1);
  check("hair type from not_sure is null", kits.hairTypeNumber("not_sure") === null);
  check("minutes under 90 stay minutes", kits.formatMinutes(20, 40) === "20 to 40 min");
  check("minutes over 90 become hours", kits.formatMinutes(300, 480) === "5 to 8 hours");
  check("a single value", kits.formatMinutes(5, 5) === "5 min");
  check("mixed units", kits.formatMinutes(45, 180) === "45 min to 3 hours");
  check("name matching ignores case and extras", kits.sameItemName("Wig stand", "Wig Stand or Mannequin Head"));
  check("different names do not match", !kits.sameItemName("Rat tail comb", "Wide Tooth Comb"));

  // ---- Fixture ----
  const data: import("@/lib/installKits").InstallKitData = {
    kits: [{ id: "crochet_braiddown", name: "E Crochet and braid-down", sort_order: 5, care_first: [], avoid_note: null, directions_url: null }],
    methods: [
      { install_type: "crochet", kit_id: "crochet_braiddown", label: "Crochet", offer: "yes", first_time_min_minutes: 180, first_time_max_minutes: 300, practiced_min_minutes: 120, practiced_max_minutes: 240, lasts_min_days: 28, lasts_max_days: 56, lasts_note: "4 to 8 weeks", upkeep: null, helper_needed: false },
      { install_type: "fusion_k_tips", kit_id: "crochet_braiddown", label: "Fusion or k-tips", offer: "no", first_time_min_minutes: null, first_time_max_minutes: null, practiced_min_minutes: null, practiced_max_minutes: null, lasts_min_days: null, lasts_max_days: null, lasts_note: null, upkeep: null, helper_needed: false },
    ],
    items: [
      { kit_id: null, name: "Satin bonnet", kind: "supply", note: null, price_usd: 8, catalog_product_id: null, sort_order: 1 },
      { kit_id: null, name: "Directions card with QR code to the step video", kind: "guide", note: null, price_usd: null, catalog_product_id: null, sort_order: 2 },
      { kit_id: "crochet_braiddown", name: "Crochet (latch hook) needle", kind: "tool", note: null, price_usd: null, catalog_product_id: null, sort_order: 1 },
    ],
    fit: [
      { install_type: "crochet", hair_type: 1, rating: "not_advised", type4_caveat: false, why: "The cornrow base does not hold on straight hair." },
      { install_type: "crochet", hair_type: 4, rating: "best", type4_caveat: true, why: "Traditional." },
    ],
    notes: [{ key: "type4_wear", note: "Shorter wear.", sort_order: 1 }],
  };

  const method = kits.findMethod(data, "crochet")!;
  check("time line has first time, practiced and lifespan", kits.methodTimeLine(method) === "First time: 3 to 5 hours (practiced: 2 to 4 hours). Lasts: 4 to 8 weeks.");
  check("a method that is not offered has no time line", kits.methodTimeLine(kits.findMethod(data, "fusion_k_tips")!) === null);
  const fit1 = kits.fitFor(data, "crochet", "1a");
  check("fit lookup by hair type", fit1?.rating === "not_advised");
  check("warning for not advised", (kits.fitWarning(fit1, method) ?? "").startsWith("Crochet is not advised for your hair type."));
  check("no warning when it is a great fit", kits.fitWarning(kits.fitFor(data, "crochet", "4c"), method) === null);
  check("type 4 note joins the install note", (kits.installNoteFor(data, "crochet", "4c") ?? "").includes("Shorter wear."));
  check("no fit when hair type is unknown", kits.fitFor(data, "crochet", null) === null);

  // ---- Cart ----
  const hair: CartItem = { product_id: null, product_name: "Sample braiding hair", product_type: "fake_hair", seller_type: "qoyl_seller", seller_url: "", affiliate_url: null, price_estimate: null, compat_score: null, quantity: 1, status: "pending" };
  const tool = (name: string): CartItem => ({ ...hair, product_name: name, product_type: "tool" });
  const tutorial: CartItem = { ...hair, product_name: "Tutorial", product_type: "tutorial" };
  const before = [hair, tool("Satin Bonnet or Silk Pillowcase"), tool("Wide Tooth Comb"), tutorial];
  const after = kits.applyInstallKit(before, data, "crochet", "1a");
  const kitRows = after.filter((i) => i.kit_item);
  check("fee plus 3 included items added", kitRows.length === 4);
  check("tool the kit already includes is not shown twice", !after.some((i) => !i.kit_item && i.product_name === "Satin Bonnet or Silk Pillowcase"));
  check("other tools stay", after.some((i) => i.product_name === "Wide Tooth Comb"));
  check("tutorial stays last", after[after.length - 1].product_type === "tutorial");
  check("hair item carries the install note", Boolean(after.find((i) => i.product_type === "fake_hair")?.install_note));
  const fee = kitRows.find((i) => i.kit_kind === "fee")!;
  check("one flat fee line of $15", kitRows.filter((i) => i.kit_kind === "fee").length === 1 && fee.price_estimate === 15 && kits.INSTALL_KIT_FEE_USD === 15);
  check("fee line comes first in the kit", kitRows[0] === fee);
  check("checkout charges the fee", resolvePrice(fee, new Map()) === 15 && resolvePriceDetail(fee, new Map()).price === 15);
  const included = kitRows.filter((i) => i.kit_kind !== "fee");
  check("included items carry no price, even if the table has one", included.every((i) => i.price_estimate == null) && data.items.some((r) => r.price_usd === 8));
  check("checkout never charges or guesses for included items", included.every((i) => resolvePrice(i, new Map()) === null && resolvePriceDetail(i, new Map()).price === null));
  check("kit total is exactly $15", kitRows.reduce((sum, i) => sum + (resolvePrice(i, new Map()) ?? 0), 0) === 15);
  check("not offered method adds no kit", kits.applyInstallKit(before, data, "fusion_k_tips", "1a").every((i) => !i.kit_item));
  check("no data leaves the cart unchanged", kits.applyInstallKit(before, null, "crochet", "1a") === before);

  console.log(failed === 0 ? "\nAll install kit checks passed." : `\n${failed} install kit check(s) failed.`);
  process.exit(failed === 0 ? 0 : 1);
}
main();
