// Checks the photobooth logic that needs no database: short codes, look and
// color data, exact-color hair matching, and the color note. Run with:
//   npm run booth:check
export {};

process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://localhost";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "placeholder";
process.env.SUPABASE_SERVICE_ROLE_KEY ??= "placeholder";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "  ok  " : "  FAIL"} ${name}${!ok && detail ? ` (${detail})` : ""}`);
  if (!ok) failed++;
}

async function main() {
  const { newShortCode, normalizeShortCode } = await import("@/lib/booth/codes");
  const { BOOTH_LOOKS, BOOTH_COLORS, boothTryOnPrompt } = await import("@/lib/boothLooks");
  const { matchSampleHair } = await import("@/lib/fakeHairMatcher");
  const { colorNote, COLOR_CARE_KEYWORDS } = await import("@/lib/booth/cart");

  // Short codes
  const codes = new Set<string>();
  for (let i = 0; i < 2000; i++) codes.add(newShortCode());
  check("2000 codes are unique", codes.size === 2000);
  check("codes are 8 characters", Array.from(codes).every((c) => c.length === 8));
  check("codes avoid look-alike characters", Array.from(codes).every((c) => !/[01OIL]/.test(c)));
  const sample = Array.from(codes)[0];
  check("typed code with spaces and lowercase still works", normalizeShortCode(` ${sample.slice(0, 4).toLowerCase()}-${sample.slice(4)} `) === sample);
  check("a bad code is refused", normalizeShortCode("ABC") === null && normalizeShortCode("0000OOOO") === null);

  // Data
  check("36 looks", BOOTH_LOOKS.length === 36);
  check("18 colors", BOOTH_COLORS.length === 18);
  check("look ids are unique", new Set(BOOTH_LOOKS.map((l) => l.id)).size === BOOTH_LOOKS.length);
  check("color ids are unique", new Set(BOOTH_COLORS.map((c) => c.id)).size === BOOTH_COLORS.length);
  check("every try-on prompt names the color", BOOTH_LOOKS.every((l) => boothTryOnPrompt(l, BOOTH_COLORS[0]).includes(BOOTH_COLORS[0].promptPhrase)));
  check("no color means natural color in the prompt", BOOTH_LOOKS.every((l) => !boothTryOnPrompt(l, null).includes("{color}")));
  check("color care keywords exist for toning and color safe", COLOR_CARE_KEYWORDS.toning.length > 0 && COLOR_CARE_KEYWORDS.color_safe.length > 0);

  // Exact color matching (booth mode)
  const base = { styleName: "Box Braids", hairPreference: "synthetic_only" as const, curlType: null, hairColor: "black", hairLength: "waist length", installType: null };
  const blonde = BOOTH_COLORS.find((c) => c.id === "platinum")!;
  const gap = BOOTH_COLORS.find((c) => c.id === "hot-pink")!;
  const exact = matchSampleHair({ ...base, targetColorCodes: blonde.hairCodes });
  check("platinum finds hair", exact.length > 0);
  check("platinum picks only a color that is in the picked codes", exact.every((m) => !m.matched_color || blonde.hairCodes.includes(m.matched_color)));
  check("platinum top pick is a real code match", Boolean(exact[0]?.matched_color));
  const none = matchSampleHair({ ...base, targetColorCodes: gap.hairCodes });
  check("a color with no hair never reports a matched color", none.every((m) => !m.matched_color));
  const natural = matchSampleHair({ ...base, hairColor: "jet black" });
  check("website behavior unchanged: natural black still blends to black codes", Boolean(natural[0]?.matched_color));

  // Color note
  check("no note when the shade matched", colorNote(blonde, "613") === null);
  check("note names the color when it is not in stock", (colorNote(gap, null) ?? "").includes(gap.label));
  check("note has no em dash", !(colorNote(gap, null) ?? "").includes("\u2014"));

  // Kiosk: cutting each person out of the group photo and blending them back
  const { cropBox, maskStops } = await import("@/lib/booth/kioskClient");
  const { allShotPaths, shotLookPath, shotPhotoPath, SHOTS_PER_PERSON } = await import("@/lib/booth/storage");
  const { lookPhotoPath, lookPhotoUrl } = await import("@/lib/booth/lookPhotos");
  const W = 1920;
  const H = 1080;
  const solo = cropBox(W, H, 0, 1);
  check("solo crop is a centered 4:3 piece", solo.h === H && Math.abs(solo.x + solo.w / 2 - W / 2) < 1 && Math.abs(solo.w / solo.h - 4 / 3) < 0.01);
  for (const n of [2, 3, 4]) {
    const boxes = Array.from({ length: n }, (_, i) => cropBox(W, H, i, n));
    check(`${n} people: every crop stays inside the photo`, boxes.every((b) => b.x >= 0 && b.x + b.w <= W + 0.001 && b.h === H));
    check(`${n} people: crops run left to right`, boxes.every((b, i) => i === 0 || b.x > boxes[i - 1].x));
    const centers = boxes.map((b) => b.x + b.w / 2);
    check(`${n} people: each crop is centered on its own spot`, centers.every((c, i) => Math.abs(c - (W / n) * (i + 0.5)) < W / n / 2));
    check(`${n} people: each crop covers the person's whole column`, boxes.every((b, i) => b.x <= (W / n) * i + 0.001 && b.x + b.w >= (W / n) * (i + 1) - 0.001));
    for (let i = 0; i < n; i++) {
      const stops = maskStops(W, boxes[i], i, n, 70);
      check(`${n} people, person ${i + 1}: blend mask is valid`, stops.every(([pos, alpha]) => pos >= 0 && pos <= 1 && alpha >= 0 && alpha <= 1) && stops.every(([pos], k) => k === 0 || pos >= stops[k - 1][0]));
      const edgeLeft = stops[0];
      const edgeRight = stops[stops.length - 1];
      check(`${n} people, person ${i + 1}: opaque at photo edges, faded at neighbors`, (i === 0 ? edgeLeft[1] === 1 : stops.some(([, a]) => a === 0)) && (i === n - 1 ? edgeRight[1] === 1 : edgeRight[1] === 0));
    }
  }
  const soloStops = maskStops(W, solo, 0, 1, 70);
  check("solo cutout fades out at its own edges", soloStops[0][1] === 0 && soloStops[soloStops.length - 1][1] === 0);

  // Four photos per person: file names and cleanup
  check("4 shots per person", SHOTS_PER_PERSON === 4);
  check("shot file names are per person and per shot", shotPhotoPath("s1", 2, 3) === "s1/2-photo-3.jpg" && shotLookPath("s1", 2, 3) === "s1/2-look-3.jpg");
  const everything = allShotPaths("s1", 1);
  check("cleanup covers all 8 files for a person", everything.length === 8 && new Set(everything).size === 8);

  // Look photos
  check("look photo names", lookPhotoPath("glass-hair", null) === "looks/glass-hair.jpg" && lookPhotoPath("glass-hair", "silver") === "looks/glass-hair-silver.jpg");
  check("look photo link is public storage", lookPhotoUrl("glass-hair", "silver").includes("/storage/v1/object/public/booth-looks/looks/glass-hair-silver.jpg"));
  const names = new Set<string>();
  for (const l of BOOTH_LOOKS) {
    names.add(lookPhotoPath(l.id, null));
    for (const c of BOOTH_COLORS) names.add(lookPhotoPath(l.id, c.id));
  }
  check("every look and color has its own file name", names.size === BOOTH_LOOKS.length * (BOOTH_COLORS.length + 1));

  console.log(failed === 0 ? "\nAll booth checks passed." : `\n${failed} booth check(s) failed.`);
  process.exit(failed === 0 ? 0 : 1);
}
main();
