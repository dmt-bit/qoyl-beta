// Checks the rules behind Style Match hair: how hair is scored for a person,
// which sample hair shows up for which style and install, that samples never
// get charged, and that tutorials are ranked by what actually fits the look.
// Pure logic, no database.
// Run with:  npm run hair:check

// Makes this file a module so its helper names do not clash with other scripts.
export {};

process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://localhost";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "placeholder";

import type { HairFitAttrs, HairFitContext } from "@/lib/hairFit";
import type { FakeHairMatchInput } from "@/lib/fakeHairMatcher";
import type { StyleShoppingList } from "@/lib/styleShoppingList";

let failed = 0;
function check(label: string, ok: boolean, detail = "") {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${label}${ok ? "" : `  [${detail}]`}`);
  if (!ok) failed++;
}

async function main() {
  // Loaded after the env defaults above, because lib/ code reads them on import.
  const { scoreHairFit } = await import("@/lib/hairFit");
  const { matchSampleHair } = await import("@/lib/fakeHairMatcher");
  const { SAMPLE_HAIR, SAMPLE_HAIR_PURCHASABLE, isSampleItem } = await import("@/lib/sampleHair");
  const { buildTutorialQuery, rankPosts, rankVideos, scoreTutorialText } = await import("@/lib/tutorialRanking");
  const { buildCartItems, selectCartProducts } = await import("@/lib/styleCart");
  const care = await import("@/lib/hairCareFit");

const baseCtx: HairFitContext = {
  styleName: "Knotless Box Braids", hairPreference: "synthetic_only", curlType: "4C",
  colorFamily: "black", lengthLabel: "waist length", isWigInstall: false,
};
const goodAttrs: HairFitAttrs = {
  styleExact: true, styleWildcard: false, material: "synthetic", canHeatStyle: false,
  blendsWithCurlTypes: ["4C", "4B"], colorMatch: { color: "1B", quality: 100 }, packs: 7, shedRating: 1,
  features: ["Pre-stretched"],
};

console.log("Hair fit scoring");
{
  const best = scoreHairFit(goodAttrs, baseCtx);
  check("a hair that meets every factor scores 100", best.score === 100, String(best.score));
  check("perfect fit is labelled Best match", best.label === "Best match");
  check("reasons name the style, texture, color and pack count",
    best.reasons.some((r) => /knotless box braids/i.test(r)) &&
    best.reasons.some((r) => /4c/i.test(r)) &&
    best.reasons.some((r) => /color 1B/i.test(r)) &&
    best.reasons.some((r) => /7 packs for waist length/.test(r)), best.reasons.join(" | "));
  check("at most 5 reasons", best.reasons.length <= 5, String(best.reasons.length));

  const wrongMaterial = scoreHairFit({ ...goodAttrs, material: "human" }, baseCtx);
  check("wrong material for the stated preference scores lower", wrongMaterial.score < best.score, String(wrongMaterial.score));

  const noColor = scoreHairFit({ ...goodAttrs, colorMatch: null }, baseCtx);
  check("no color match scores lower", noColor.score < best.score);

  // Factors that do not apply must not drag the score down.
  const sparseCtx: HairFitContext = { ...baseCtx, hairPreference: null, curlType: null, colorFamily: null };
  const sparse = scoreHairFit({ ...goodAttrs, colorMatch: null, blendsWithCurlTypes: [] }, sparseCtx);
  check("unknown preference, texture and color are not penalised", sparse.score >= 90, String(sparse.score));

  const exact = scoreHairFit({ ...goodAttrs, styleExact: true }, baseCtx);
  const wildcard = scoreHairFit({ ...goodAttrs, styleExact: false, styleWildcard: true }, baseCtx);
  check("made-for-style beats works-with-everything", exact.score > wildcard.score);

  const sheds = scoreHairFit({ ...goodAttrs, shedRating: 8 }, baseCtx);
  check("heavy shedding lowers the score", sheds.score < best.score);
  check("score stays within 0 to 100", [best, wrongMaterial, noColor, sparse, sheds].every((f) => f.score >= 0 && f.score <= 100));

  const sameFamily = scoreHairFit({ ...goodAttrs, blendsWithCurlTypes: ["4A"] }, baseCtx);
  const otherFamily = scoreHairFit({ ...goodAttrs, blendsWithCurlTypes: ["3A"] }, baseCtx);
  check("a similar curl family beats an unrelated one", sameFamily.score > otherFamily.score);
}

console.log("Sample hair selection");
{
  const input = (o: Partial<FakeHairMatchInput>): FakeHairMatchInput => ({
    styleName: "Knotless Box Braids", hairPreference: null, curlType: "4C", hairColor: "black",
    hairLength: "waist length", installType: "diy_at_home", ...o,
  });

  const ids = SAMPLE_HAIR.map((p) => p.id);
  check("every sample id starts with sample-", ids.every((i) => i.startsWith("sample-")));
  check("sample ids are unique", new Set(ids).size === ids.length);
  check("sample hair is not purchasable", SAMPLE_HAIR_PURCHASABLE === false);

  const braids = matchSampleHair(input({}));
  check("braid style gets braiding hair", braids.length > 0 && braids[0].product_name.toLowerCase().includes("braiding"), braids.map((b) => b.id).join(","));
  check("braid style never gets a wig or bundles", braids.every((b) => !/wig|bundles|clip/i.test(b.product_name)), braids.map((b) => b.id).join(","));
  check("every sample match is flagged as a sample with no link", braids.every((b) => b.is_sample && b.product_url === ""));
  check("matches are sorted best fit first", braids.every((b, i) => i === 0 || braids[i - 1].fit_score >= b.fit_score));
  check("waist length quotes waist pack counts", braids[0].packs_length_label === "waist length" && (braids[0].packs_recommended ?? 0) >= 4);
  check("black hair gets a black color code", braids[0].matched_color === "1" || braids[0].matched_color === "1B", String(braids[0].matched_color));

  const wigs = matchSampleHair(input({ styleName: "Curly Lace Wig", installType: "glue_tape_wig" }));
  check("wig install gets wigs only", wigs.length > 0 && wigs.every((w) => /wig/i.test(w.product_name)), wigs.map((w) => w.id).join(","));

  const clips = matchSampleHair(input({ styleName: "Volume Curls", installType: "clip_ins" }));
  check("clip-in install gets clip-ins", clips.length > 0 && clips.every((c) => /clip/i.test(c.product_name)), clips.map((c) => c.id).join(","));

  const sewin = matchSampleHair(input({ styleName: "Sew In Bob", installType: "sew_in", hairPreference: "human_hair_only" }));
  check("sew-in with human preference gets human bundles", sewin.length > 0 && sewin.every((s) => s.hair_preference === "human"), sewin.map((s) => s.id).join(","));

  const human = matchSampleHair(input({ hairPreference: "human_hair_only" }));
  check("human hair preference only returns human hair", human.every((h) => h.hair_preference === "human"));

  check("natural hair only returns nothing", matchSampleHair(input({ hairPreference: "natural_hair_only" })).length === 0);

  const unknown = matchSampleHair(input({ styleName: "Silk Press", installType: null }));
  check("a style with no fitting sample returns nothing rather than a bad guess", unknown.length === 0, unknown.map((u) => u.id).join(","));

  const limited = matchSampleHair(input({ limit: 2 }));
  check("limit is respected", limited.length <= 2);

  const short = matchSampleHair(input({ hairLength: "shoulder length" }));
  check("shorter length needs fewer packs", (short[0].packs_recommended ?? 99) < (braids[0].packs_recommended ?? 0));
}

console.log("Cart and charging");
{
  const sample = matchSampleHair({
    styleName: "Knotless Box Braids", hairPreference: null, curlType: "4C", hairColor: "black",
    hairLength: "waist length", installType: "diy_at_home",
  });
  const withClick = sample.map((m) => ({ ...m, click_path: "" }));
  const shoppingList = {
    fakeHairCatalogMatches: withClick, fakeHair: [], hairCare: [], tools: [],
  } as unknown as StyleShoppingList;
  const items = buildCartItems({ shoppingList, tutorial: null, installType: "diy_at_home", requiresFakeHair: true });
  const hair = items.find((i) => i.product_type === "fake_hair");
  check("cart leads with sample hair when no seller matches", !!hair && hair.is_sample === true);
  check("cart hair quantity is the recommended pack count", !!hair && hair.quantity === sample[0].packs_recommended, String(hair?.quantity));
  check("cart hair carries fit reasons and a pack note", !!hair && (hair.fit_reasons?.length ?? 0) > 0 && /packs for waist length/.test(hair.pack_note ?? ""));
  check("isSampleItem spots a sample even if the flag was dropped", !!hair && isSampleItem({ product_id: hair.product_id }));
  check("a real product is not a sample", !isSampleItem({ product_id: "9f1c2d", is_sample: false }));
  const demoItems = buildCartItems({ shoppingList, tutorial: null, installType: null, requiresFakeHair: true, demo: true });
  check("demo looks tag every item", demoItems.length > 0 && demoItems.every((i) => i.demo === true));
  check("normal looks are not tagged demo", items.every((i) => i.demo !== true));
}

console.log("Tutorial ranking");
{
  const ctx = { styleName: "Knotless Box Braids", installType: "diy_at_home" as const, curlType: "4C", hairPreference: "synthetic_only" as const };

  const q = buildTutorialQuery(ctx);
  check("search query names the style", q.toLowerCase().includes("knotless box braids"), q);
  check("at-home install does not swap the style for 'wash and go'", !/wash and go/i.test(q), q);
  const wigQ = buildTutorialQuery({ ...ctx, styleName: "Curly Bob", installType: "glue_tape_wig" });
  check("wig install adds the install to the search", /lace wig install/.test(wigQ) && wigQ.includes("Curly Bob"), wigQ);

  const on = scoreTutorialText("Knotless Box Braids Tutorial for Beginners | 4C hair, pre-stretched braiding hair", ctx);
  const off = scoreTutorialText("Wash and go on 4C hair", ctx);
  const noise = scoreTutorialText("Knotless Box Braids haul and review", ctx);
  check("a video about the style scores far above an unrelated one", on.fit_score > off.fit_score + 40, `${on.fit_score} vs ${off.fit_score}`);
  check("reaction, review and haul videos are marked down", noise.fit_score < on.fit_score);
  check("reasons explain why a video fits", on.why.some((w) => /knotless box braids/i.test(w)), on.why.join(" | "));

  const videos = [
    { videoId: "a", title: "My Wash and Go routine", channelTitle: "x" },
    { videoId: "b", title: "Knotless Box Braids Tutorial | step by step", channelTitle: "y" },
    { videoId: "c", title: "Braiding hair haul review", channelTitle: "z" },
  ];
  const ranked = rankVideos(videos, ctx);
  check("best-fitting video comes first", ranked[0].videoId === "b", ranked.map((v) => v.videoId).join(","));

  const posts = [
    { title: "Wash day for 4C hair", category: "wash day", hair_type: "4" },
    { title: "Knotless braids from start to finish", category: "protective styles", hair_type: "all" },
    { title: "Silk press at home", category: "heat", hair_type: "4" },
  ];
  const rp = rankPosts(posts, ctx, "4");
  check("an unrelated post is not shown just because the hair type matches", !rp.some((p) => p.title.startsWith("Wash day")), rp.map((p) => p.title).join(","));
  check("the post about the style is kept and first", rp[0]?.title.startsWith("Knotless"), rp.map((p) => p.title).join(","));
}

  console.log("Care for the added hair");
  {
    const braidCtx = { installType: "diy_at_home" as const, styleIsBraided: true, heatStyled: false };
    const wigCtx = { installType: "glue_tape_wig" as const, styleIsBraided: false, heatStyled: true };
    const base = ["shampoo", "conditioner", "styler", "heat-protectant", "blow-dry-cream", "leave-in", "oil"];

    const k = (o: Partial<Parameters<typeof care.resolveAddedHairKind>[0]>) =>
      care.resolveAddedHairKind({ addsHair: true, preference: null, matchedMaterial: null, fakeHairType: null, styleIsBraided: false, ...o });
    check("no added hair means no material care", k({ addsHair: false, preference: "synthetic_only" }) === null);
    check("natural hair only means no material care", k({ preference: "natural_hair_only" }) === null);
    check("the person's stated preference wins over the matched hair", k({ preference: "human_hair_only", matchedMaterial: "synthetic" }) === "human");
    check("matched hair decides when no preference was given", k({ matchedMaterial: "synthetic" }) === "synthetic" && k({ matchedMaterial: "heat_resistant_synthetic" }) === "heat_resistant_synthetic");
    check("braiding styles default to synthetic when nothing else is known", k({ styleIsBraided: true }) === "synthetic");
    check("unknown hair on a non-braided style stays unknown", k({}) === null);

    const syn = care.applyCareCategories(base, "synthetic", braidCtx);
    check("synthetic drops heat protectant and blow dry cream", !syn.includes("heat-protectant") && !syn.includes("blow-dry-cream"), syn.join(","));
    check("synthetic braids add scalp and braid spray care", syn.includes("scalp-treatment") && syn.includes("braid-spray"), syn.join(","));
    check("synthetic wig adds wig care", care.applyCareCategories(base, "synthetic", wigCtx).includes("wig-care"));
    check("heat resistant keeps heat protectant for a heat styled wig", care.applyCareCategories(base, "heat_resistant_synthetic", wigCtx).includes("heat-protectant"));
    check("human hair wig gets heat protection and wig care", (() => { const h = care.applyCareCategories(base, "human", wigCtx); return h.includes("heat-protectant") && h.includes("wig-care"); })());
    check("no kind leaves the categories untouched", care.applyCareCategories(base, null, braidCtx) === base);

    const m = (kind: any, name: string, cat = "leave-in", ctx: any = braidCtx) => care.materialModifier(kind, { productName: name, categorySlug: cat }, ctx);
    check("braid spray is boosted for synthetic hair", m("synthetic", "Lightweight Braid Spray").delta > 0 && !!m("synthetic", "Lightweight Braid Spray").reason);
    check("scalp care is boosted for synthetic hair", m("synthetic", "Tea Tree Scalp Spray").delta > 0);
    check("heat protectant is heavily penalised for synthetic hair", m("synthetic", "Silk Heat Protectant Spray", "heat-protectant").delta <= -20);
    check("heat protectant is welcome on heat resistant hair", m("heat_resistant_synthetic", "Silk Heat Protectant Spray", "heat-protectant", wigCtx).delta > 0);
    check("heavy butter is penalised on synthetic hair", m("synthetic", "Whipped Shea Butter Cream").delta < 0);
    check("protein repair is penalised on synthetic hair", m("synthetic", "Keratin Protein Repair Mask").delta < 0);
    check("heat protectant is boosted for human hair under heat", m("human", "Heat Protectant Spray", "heat-protectant", wigCtx).delta > 0);
    check("a neutral product is not changed", m("synthetic", "Daily Clay Shampoo", "shampoo").delta === 0);
    check("no kind means no change", m(null, "Heat Protectant Spray").delta === 0);

    const tools = [{ name: "Flat iron" }, { name: "Rat-tail comb" }, { name: "Diffuser" }, { name: "Satin bonnet" }];
    const safe = care.toolsSafeForHair(tools, "synthetic");
    check("heat tools are removed for synthetic hair", safe.map((t) => t.name).join(",") === "Rat-tail comb,Satin bonnet", safe.map((t) => t.name).join(","));
    check("heat tools stay for human and heat resistant hair", care.toolsSafeForHair(tools, "human").length === 4 && care.toolsSafeForHair(tools, "heat_resistant_synthetic").length === 4);

    check("synthetic note says it cannot take heat", /cannot take heat/.test(care.careNote("synthetic") ?? ""));
    check("no kind means no note", care.careNote(null) === null);

    // Cart keeps the material care picks even when generic products score higher.
    const mk = (id: string, score: number, reason: string | null) => ({ catalogProductId: id, score, hairCareReason: reason });
    const pool = [mk("a", 95, null), mk("b", 94, null), mk("c", 93, null), mk("d", 92, null), mk("e", 91, null), mk("f", 60, "Gentle on synthetic hair"), mk("g", 55, "Gentle on synthetic hair")];
    const picked = selectCartProducts(pool);
    check("cart holds at most 5 products", picked.length === 5, String(picked.length));
    check("cart keeps at least 2 material care picks", picked.filter((p) => p.hairCareReason).length >= 2, picked.map((p) => p.catalogProductId).join(","));
    check("highest scoring generic picks are kept alongside", picked.some((p) => p.catalogProductId === "a"));
    check("without care picks the cart is unchanged", selectCartProducts([mk("a", 90, null), mk("b", 80, null)]).length === 2);
  }

console.log(failed === 0 ? "\nAll hair checks passed." : `\n${failed} hair check(s) FAILED.`);
  process.exit(failed === 0 ? 0 : 1);
}

main();
