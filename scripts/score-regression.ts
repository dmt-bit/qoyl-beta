// Scoring regression set. Run with:  npm run score:check
//
// Every scoring fix so far started with someone spotting a bad result by
// eye. This encodes those judgments (and the intent behind each tweak) as
// checks, so a future change that quietly breaks one fails loudly instead.
//
// How it works: the scoring engine's pure core (resolveScoreResult) is run
// against hand-written ingredient lists, with no database. Ingredients
// without an explicit score fall back to the engine's function defaults;
// ingredients given a score below simulate a compatibility_scores row. The
// named products are REPRESENTATIVE formulas written to capture the product
// type, not the exact labels. Checks are directional or banded (A beats B,
// score under N) rather than exact numbers, so ordinary tuning does not
// trip them but a real regression does.

// Makes this file a module so its helper names do not clash with other scripts.
export {};

process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://localhost";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "placeholder";

type Ing = [inci: string, fn: string | null, dbScore?: number];
type Product = { name: string; category: string; ings: Ing[] };
type ProfileInput = {
  curl: string;
  zip?: string;
  porosity?: string;
  strand?: string;
  filter?: string;
  storedClimate?: string | null;
};

let passed = 0;
const failures: string[] = [];

function check(label: string, ok: boolean, detail: string) {
  if (ok) {
    passed++;
    console.log(`  ok    ${label}`);
  } else {
    failures.push(`${label}  [${detail}]`);
    console.log(`  FAIL  ${label}  [${detail}]`);
  }
}

async function main() {
  const { resolveScoreResult, buildScoringProfile } = await import("@/lib/compatibility");

  function score(product: Product, input: ProfileInput) {
    const profile = buildScoringProfile({
      curl_type: input.curl,
      porosity: input.porosity ?? "medium",
      scalp_condition: null,
      climate: input.storedClimate ?? null,
      water_hardness: null,
      zip_code: input.zip ?? null,
      strand_thickness: input.strand ?? null,
      shower_filter: input.filter ?? null,
    });
    const ingredients = product.ings.map(([inci, fn], i) => ({
      id: `i${i}`,
      inci_name: inci,
      common_name: inci,
      position: i + 1,
      primary_function: fn,
      secondary_function: null,
    }));
    const rows = product.ings.flatMap(([, , db], i) =>
      db === undefined
        ? []
        : [{ ingredient_id: `i${i}`, scalp_condition: null, hair_type: null, score: db, rating: db >= 8 ? "good" : db >= 5 ? "neutral" : "caution" }]
    );
    return resolveScoreResult(ingredients, rows, profile, product.category, product.name);
  }
  const s = (p: Product, i: ProfileInput) => score(p, i).normalizedScore;

  const MIAMI = "33101";
  const JACKSONVILLE = "32202";
  const PHOENIX = "85001";
  const DENVER = "80202";

  const TAIL: Ing[] = [
    ["Citric Acid", "ph_adjuster", 6], ["Sodium Benzoate", "preservative", 6], ["Potassium Sorbate", "preservative", 6],
    ["Phenoxyethanol", "preservative", 6], ["Parfum", "fragrance", 5], ["Linalool", "fragrance", 5],
    ["Limonene", "fragrance", 5], ["Camellia Sinensis Leaf Extract", "antioxidant", 7],
    ["Chamomilla Recutita Flower Extract", "antioxidant", 7], ["Tocopherol", "antioxidant", 7],
    ["Xanthan Gum", "thickener", 6], ["Sodium Hydroxide", "ph_adjuster", 6],
  ];

  // ---- Representative products ------------------------------------------
  const gelLock: Product = {
    name: "Gel Lock Edge Control", category: "gel",
    ings: [["Aqua", "solvent"], ["Petrolatum", "occlusive"], ["Cera Alba", "occlusive"], ["Ricinus Communis Seed Oil", "occlusive"], ["Glycerin", "humectant"], ["Carbomer", "thickener"], ...TAIL],
  };
  const honeyCustard: Product = {
    name: "Honey Curl Custard", category: "curl-cream",
    ings: [["Aqua", "solvent"], ["Glycerin", "humectant"], ["Cetearyl Alcohol", "emollient"], ["Butyrospermum Parkii Butter", "emollient"], ["Mel", "humectant"], ["Cocos Nucifera Oil", "emollient"], ...TAIL],
  };
  const honeyFoam: Product = {
    name: "Honey Curl Setting Foam", category: "mousse",
    ings: [["Aqua", "solvent"], ["Polyquaternium-11", "conditioning_agent"], ["PVP", "film_former"], ["Mel", "humectant"], ["Glycerin", "humectant"], ...TAIL],
  };
  const heatProtectant: Product = {
    name: "Silk Heat Protectant Spray", category: "heat-protectant",
    ings: [["Aqua", "solvent"], ["Cyclopentasiloxane", "film_former"], ["Dimethiconol", "film_former"], ["Hydrolyzed Keratin", "protein"], ["Argania Spinosa Kernel Oil", "emollient"], ...TAIL],
  };
  const humectantLeaveIn: Product = {
    name: "Moisture Leave-In", category: "leave-in",
    ings: [["Aqua", "solvent"], ["Glycerin", "humectant"], ["Propanediol", "humectant"], ["Cetearyl Alcohol", "emollient"], ["Behentrimonium Chloride", "conditioning_agent"], ["Panthenol", "humectant"], ...TAIL],
  };
  const siliconeSerum: Product = {
    name: "Anti-Frizz Smoothing Serum", category: "oil",
    ings: [["Cyclopentasiloxane", "film_former"], ["Dimethicone", "film_former"], ["Argania Spinosa Kernel Oil", "emollient"], ["Dimethiconol", "film_former"], ...TAIL],
  };
  const lightOil: Product = {
    name: "Weightless Shine Oil", category: "oil",
    ings: [["Simmondsia Chinensis Seed Oil", "emollient"], ["Vitis Vinifera Seed Oil", "emollient"], ["Squalane", "emollient"], ["Tocopherol", "antioxidant"]],
  };
  const richButterCream: Product = {
    name: "Rich Shea Butter Cream", category: "leave-in",
    ings: [["Aqua", "solvent"], ["Butyrospermum Parkii Butter", "emollient"], ["Cetyl Alcohol", "emollient"], ["Cocos Nucifera Oil", "emollient"], ["Ricinus Communis Seed Oil", "occlusive"], ["Glycerin", "humectant"], ...TAIL],
  };

  console.log("\nProduct fit by hair type (1c in Miami asking for the wrong products)");
  const m1c: ProfileInput = { curl: "1c", zip: MIAMI };
  const m4c: ProfileInput = { curl: "4c", zip: MIAMI };
  check("edge control / gel lock scores low for 1c", s(gelLock, m1c) < 50, `1c=${s(gelLock, m1c)}`);
  check("edge control scores far better for 4c than 1c", s(gelLock, m4c) - s(gelLock, m1c) >= 20, `4c=${s(gelLock, m4c)} 1c=${s(gelLock, m1c)}`);
  check("curl custard scores low for 1c", s(honeyCustard, m1c) < 50, `1c=${s(honeyCustard, m1c)}`);
  check("curl custard scores better for 4c than 1c", s(honeyCustard, m4c) > s(honeyCustard, m1c), `4c=${s(honeyCustard, m4c)} 1c=${s(honeyCustard, m1c)}`);
  // A light mousse is a milder miss than a heavy custard, so this is relative
  // (well below the same product on 3b) rather than an absolute floor.
  const m3b: ProfileInput = { curl: "3b", zip: MIAMI };
  check("curl setting foam scores clearly lower for 1c than 3b (>= 10)", s(honeyFoam, m3b) - s(honeyFoam, m1c) >= 10, `3b=${s(honeyFoam, m3b)} 1c=${s(honeyFoam, m1c)}`);
  check("heat protectant scores well for 1c", s(heatProtectant, m1c) >= 70, `1c=${s(heatProtectant, m1c)}`);
  check("heat protectant beats gel lock for 1c by a wide margin", s(heatProtectant, m1c) - s(gelLock, m1c) >= 25, `${s(heatProtectant, m1c)} vs ${s(gelLock, m1c)}`);

  console.log("\nClimate and city");
  const c = (zip: string, curl = "1c"): ProfileInput => ({ curl, zip });
  check("humectant leave-in: Miami beats Phoenix (1c)", s(humectantLeaveIn, c(MIAMI)) - s(humectantLeaveIn, c(PHOENIX)) >= 5, `${s(humectantLeaveIn, c(MIAMI))} vs ${s(humectantLeaveIn, c(PHOENIX))}`);
  check("humectant leave-in: Miami differs from Jacksonville (tropical vs humid)", s(humectantLeaveIn, c(MIAMI)) !== s(humectantLeaveIn, c(JACKSONVILLE)), `${s(humectantLeaveIn, c(MIAMI))} vs ${s(humectantLeaveIn, c(JACKSONVILLE))}`);
  check("silicone serum (no humectants) still moves with climate: Miami beats Phoenix (1c)", s(siliconeSerum, c(MIAMI)) > s(siliconeSerum, c(PHOENIX)), `${s(siliconeSerum, c(MIAMI))} vs ${s(siliconeSerum, c(PHOENIX))}`);
  check("light oil (no humectants) moves with climate: Phoenix beats Miami (4c)", s(lightOil, c(PHOENIX, "4c")) - s(lightOil, c(MIAMI, "4c")) >= 3, `${s(lightOil, c(PHOENIX, "4c"))} vs ${s(lightOil, c(MIAMI, "4c"))}`);
  check("cold-dry (Denver) rewards oil more than dry (Phoenix) for 4c", s(lightOil, c(DENVER, "4c")) > s(lightOil, c(PHOENIX, "4c")), `${s(lightOil, c(DENVER, "4c"))} vs ${s(lightOil, c(PHOENIX, "4c"))}`);
  check("climate effect differs by hair type (serum Miami-Phoenix gap, 1c vs 4c)", (s(siliconeSerum, c(MIAMI)) - s(siliconeSerum, c(PHOENIX))) !== (s(siliconeSerum, c(MIAMI, "4c")) - s(siliconeSerum, c(PHOENIX, "4c"))), "gaps identical");

  console.log("\nZip drives climate");
  const stale = buildScoringProfile({ curl_type: "1c", porosity: "medium", scalp_condition: null, climate: "dry", water_hardness: null, zip_code: MIAMI });
  check("a zip overrides a stale stored climate", stale.climate === "tropical", `climate=${stale.climate}`);
  const noZip = buildScoringProfile({ curl_type: "1c", porosity: "medium", scalp_condition: null, climate: "dry", water_hardness: null });
  check("with no zip the stored climate is kept", noZip.climate === "dry", `climate=${noZip.climate}`);
  const badZip = buildScoringProfile({ curl_type: "1c", porosity: "medium", scalp_condition: null, climate: "dry", water_hardness: null, zip_code: "abc" });
  check("an invalid zip falls back to the stored climate", badZip.climate === "dry", `climate=${badZip.climate}`);

  console.log("\nStrand thickness and shower filter");
  const fine = s(richButterCream, { curl: "2b", zip: MIAMI, strand: "fine" });
  const med = s(richButterCream, { curl: "2b", zip: MIAMI, strand: "medium" });
  const coarse = s(richButterCream, { curl: "2b", zip: MIAMI, strand: "coarse" });
  check("heavy butter cream: fine < medium < coarse", fine < med && med < coarse, `fine=${fine} medium=${med} coarse=${coarse}`);
  const unknown = s(richButterCream, { curl: "2b", zip: MIAMI, strand: "not_sure" });
  check("unknown thickness is treated like medium", unknown === med, `not_sure=${unknown} medium=${med}`);
  const hard = buildScoringProfile({ curl_type: "2b", porosity: "medium", scalp_condition: null, climate: null, water_hardness: null, zip_code: PHOENIX });
  const filtered = buildScoringProfile({ curl_type: "2b", porosity: "medium", scalp_condition: null, climate: null, water_hardness: null, zip_code: PHOENIX, shower_filter: "yes" });
  check("Phoenix is hard water without a filter", hard.waterHardness === "hard", `got ${hard.waterHardness}`);
  check("a shower filter softens hard water to moderate", filtered.waterHardness === "moderate", `got ${filtered.waterHardness}`);

  console.log("\nFiller and harmful ingredients");
  const core: Ing[] = [["Aqua", "solvent", 6], ["Sodium Lauryl Sulfate", "surfactant", 2], ["Alcohol Denat.", "solvent", 3], ["Fragrance Mix", "fragrance", 5], ["Dimethicone", "film_former", 5], ["Cocamidopropyl Betaine", "surfactant", 6]];
  const harsh = (n: number): Product => ({ name: "Test", category: "shampoo", ings: [...core, ...TAIL.slice(0, n)] });
  const wide = (n: number) => s(harsh(n), { curl: "3b" });
  check("a long neutral tail does not rescue a harsh formula (rise <= 12)", wide(12) - wide(0) <= 12, `0=${wide(0)} 12=${wide(12)}`);
  const goodCore: Ing[] = [["Aqua", "solvent", 6], ["Glycerin", "humectant", 8], ["Panthenol", "humectant", 9], ["Behentrimonium Chloride", "conditioning_agent", 8], ["Hydrolyzed Wheat Protein", "protein", 8], ["Cetearyl Alcohol", "emollient", 8], ["Simmondsia Chinensis Seed Oil", "emollient", 9]];
  const good = (n: number): Product => ({ name: "Test", category: "leave-in", ings: [...goodCore, ...TAIL.slice(0, n)] });
  check("a long neutral tail does not punish a good formula (drop <= 5)", s(good(0), { curl: "3b" }) - s(good(12), { curl: "3b" }) <= 5, `0=${s(good(0), { curl: "3b" })} 12=${s(good(12), { curl: "3b" })}`);
  check("a harsh formula scores well below a good one", s(good(12), { curl: "3b" }) - wide(12) >= 25, `${s(good(12), { curl: "3b" })} vs ${wide(12)}`);

  const decent = (): Ing[] => Array.from({ length: 24 }, (_, i) => [`Decent ${i}`, "emollient", 7] as Ing);
  const withBad = (pos: number): Product => { const ings = decent(); ings.splice(pos - 1, 0, ["Bad Ingredient", "surfactant", 2]); return { name: "Test", category: "leave-in", ings }; };
  const clean = s({ name: "Test", category: "leave-in", ings: decent() }, { curl: "3b" });
  const bad2 = s(withBad(2), { curl: "3b" });
  const bad22 = s(withBad(22), { curl: "3b" });
  check("a poorly scored ingredient high on the label costs real points (>= 5)", clean - bad2 >= 5, `clean=${clean} pos2=${bad2}`);
  check("the same ingredient far down the label barely matters (<= 2)", clean - bad22 <= 2, `clean=${clean} pos22=${bad22}`);

  console.log("\nWhat moved your score");
  const r = score(withBad(2), { curl: "3b" });
  check("the poorly scored ingredient is listed as holding the score back", r.topHurt.some((x) => x.name === "Bad Ingredient" && x.impact < 0), `topHurt=${r.topHurt.map((x) => x.name).join(",")}`);
  const g = score(good(0), { curl: "3b" });
  check("a strong ingredient is listed as helping", g.topHelped.length > 0 && g.topHelped.every((x) => x.impact > 0), `topHelped=${g.topHelped.map((x) => x.name).join(",")}`);
  check("lists are capped at three", g.topHelped.length <= 3 && r.topHurt.length <= 3, "too many");

  console.log("\nMy Bathroom explanations");
  const { buildProductExplanation } = await import("@/lib/bathroomExplain");
  const prof = { curlType: "1c", porosity: "medium", zip: MIAMI, climate: null };
  const gelExplain = buildProductExplanation(score(gelLock, m1c), { brand: "Murray's", categorySlug: "gel", size: "4 oz" }, prof, "Gel Lock Edge Control");
  check("explanation carries the live score and a red tier for a mismatched product", gelExplain.hasScore && gelExplain.tier !== "green" && gelExplain.score === s(gelLock, m1c), `score=${gelExplain.score} tier=${gelExplain.tier}`);
  check("what-it-is names the product, brand, category and size", /Gel Lock Edge Control is a gel from Murray's \(4 oz\)/.test(gelExplain.whatItIs), gelExplain.whatItIs);
  check("a heavy product on 1c gets a fit explanation", gelExplain.reasons.length > 0, `reasons=${gelExplain.reasons.length}`);
  check("the profile line reads like the profile", gelExplain.forYou === "1c hair, medium porosity, tropical climate", gelExplain.forYou);
  const goodExplain = buildProductExplanation(score(good(0), { curl: "3b" }), { brand: null, categorySlug: "leave-in", size: null }, { curlType: "3b", porosity: "medium", zip: null, climate: "humid" }, "Test");
  check("a strong product is green and lists helping ingredients", goodExplain.tier === "green" && goodExplain.helped.length > 0, `tier=${goodExplain.tier} helped=${goodExplain.helped.length}`);
  check("the climate falls back to the stored one with no zip", goodExplain.forYou === "3b hair, medium porosity, humid climate", goodExplain.forYou);
  const noData = buildProductExplanation(null, { brand: null, categorySlug: "shampoo", size: null }, prof, "Mystery Shampoo");
  check("a product with no score says so instead of showing a number", !noData.hasScore && noData.score === null && noData.caveats.length === 1, JSON.stringify(noData.caveats));

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.log("\nFailures:");
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
