// Checks what the sample hair catalog can offer for every booth look and color.
// Pure logic, no database. Run with:  npx --yes tsx scripts/booth-coverage.ts
export {};

process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://localhost";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "placeholder";

const PREF = { human: "human_hair_only", synthetic: "synthetic_only", heat_resistant_synthetic: "heat_resistant_synthetic" } as const;
const LENGTH_TEXT = { shoulder: "shoulder length", bra_strap: "mid-back", waist: "waist length", hip: "hip length" } as const;

async function main() {
  const { matchSampleHair } = await import("@/lib/fakeHairMatcher");
  const { BOOTH_LOOKS, BOOTH_COLORS } = await import("@/lib/boothLooks");
  const { SAMPLE_HAIR } = await import("@/lib/sampleHair");
  const material = new Map(SAMPLE_HAIR.map((p) => [p.id, p.material]));

  console.log("LOOKS (default install, natural color)");
  let noHair = 0, wrongMaterial = 0;
  for (const l of BOOTH_LOOKS) {
    const m = matchSampleHair({ styleName: l.name, hairPreference: PREF[l.hairKind], curlType: null, hairColor: "black", hairLength: LENGTH_TEXT[l.length], installType: l.defaultInstall, limit: 4 });
    const top = m[0];
    const kinds = m.map((x) => `${x.product_name.replace("Sample ", "")} (${x.hair_type})`).join("; ");
    const wantsMat = l.hairKind;
    const ok = top && (top.hair_type === wantsMat || (wantsMat === "heat_resistant_synthetic" && top.hair_type?.includes("synthetic")));
    if (!top) noHair++; else if (!ok) wrongMaterial++;
    console.log(`${top ? (ok ? "ok  " : "MAT ") : "NONE"} ${l.name} [${l.defaultInstall}, wants ${wantsMat}] -> ${kinds || "nothing"}`);
  }
  console.log(`looks with no sample hair: ${noHair}; top pick material differs from the look's: ${wrongMaterial}`);

  const { TOOLS_CATALOG } = await import("@/lib/toolsData");
  const toolNames = new Set(TOOLS_CATALOG.map((t) => t.name));
  const realCategories = new Set(["butter","conditioner","curl-cream","deep-conditioner","gel","leave-in","mousse","oil","other","scalp-treatment","shampoo","styler","treatment","pre-shampoo","dry-shampoo","hairspray","co-wash","hair-mask","detangler","heat-protectant","volumizing","shine-finishing","tool","accessory"]);
  const missingTools = new Set<string>();
  const badCats = new Set<string>();
  for (const l of BOOTH_LOOKS) {
    for (const t of l.tools) if (!toolNames.has(t)) missingTools.add(t);
    for (const c of l.careCategories) if (!realCategories.has(c)) badCats.add(c);
  }
  console.log(`\ntools not in the tools catalog: ${Array.from(missingTools).join(", ") || "none"}`);
  console.log(`care categories that are not real catalog categories: ${Array.from(badCats).join(", ") || "none"}`);

  console.log("\nCOLORS (hair color words as the cart passes them today, on a human-hair wig look)");
  const l = BOOTH_LOOKS[0];
  let covered = 0, mismatched = 0;
  for (const c of BOOTH_COLORS) {
    const m = matchSampleHair({ styleName: l.name, hairPreference: "human_hair_only", curlType: null, hairColor: c.promptPhrase, hairLength: LENGTH_TEXT[l.length], installType: l.defaultInstall, limit: 4 });
    const matched = m.find((x) => x.matched_color)?.matched_color ?? null;
    const expected = c.hairCodes;
    const right = expected.length > 0 && matched !== null && expected.includes(matched);
    if (expected.length > 0) covered++;
    if (matched && !right) mismatched++;
    console.log(`${expected.length === 0 ? "GAP " : right ? "ok  " : "WRONG"} ${c.label}: wanted ${expected.join("/") || "none sold"}, cart matches ${matched ?? "no color"}`);
  }
  console.log(`colors with sample hair in that shade: ${covered} of ${BOOTH_COLORS.length}; colors the cart matches to the wrong shade: ${mismatched}`);
}
main();
