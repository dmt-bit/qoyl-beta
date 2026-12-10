// Checks the rules behind My Bathroom: which products land on the shelf (the
// routine's own picks plus a few high-scoring extras) and what the Today /
// coming-up pop-ups say. Pure logic, no database.
// Run with:  npm run shelf:check

// Makes this file a module so its helper names do not clash with other scripts.
export {};

process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://localhost";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "placeholder";

import type { RoutineProductCandidate, RoutineProductPick } from "@/lib/routineProducts";
import type { CartItem } from "@/lib/styleCart";

let failed = 0;
function check(label: string, ok: boolean, detail = "") {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${label}${ok ? "" : `  [${detail}]`}`);
  if (!ok) failed++;
}

function cand(id: string, score: number, name = `Product ${id}`): RoutineProductCandidate {
  return {
    productId: id, productName: name, brandName: "Brand", score, weight: "light", why: "", affiliateLink: null,
    priceUsd: 12, imageUrl: null, containsSulfates: false, nameKeywordBadge: null, ingredients: [],
  };
}
function pick(slug: string, primary: RoutineProductCandidate | null, alternate: RoutineProductCandidate | null = null, extra: Partial<RoutineProductPick> = {}): RoutineProductPick {
  return {
    category: slug, categoryLabel: slug, section: "regular", searchCategorySlug: slug, searchQuery: null,
    primary, alternate, noProductsYet: primary === null, budgetAlternate: null, ...extra,
  };
}

async function main() {
  const seed = await import("@/lib/shelfSeed");
  const sched = await import("@/lib/shelfSchedule");

  const baseProfile = {
    curl_type: "3b", porosity: "medium", scalp_condition: null, zip_code: "33101", climate: "dry",
    hair_concerns: ["frizz", "dryness"], color_treated: false, budget_range: null, routine_focus: "natural_hair",
    extensions: null, extension_type: null, shower_filter: null, strand_thickness: null,
  };

  console.log("\nShelf seed key");
  const k1 = seed.buildShelfSeedKey(baseProfile);
  check("the key is stable for the same profile", k1 === seed.buildShelfSeedKey({ ...baseProfile }));
  check("concern order does not change the key", k1 === seed.buildShelfSeedKey({ ...baseProfile, hair_concerns: ["dryness", "frizz"] }));
  check("a zip in a different climate changes the key", k1 !== seed.buildShelfSeedKey({ ...baseProfile, zip_code: "85001" }), "Miami and Phoenix keys equal");
  check("a new concern changes the key", k1 !== seed.buildShelfSeedKey({ ...baseProfile, hair_concerns: ["frizz", "dryness", "thinning"] }));
  check("a stale stored climate does not matter when the zip is valid", seed.buildShelfSeedKey({ ...baseProfile, climate: "dry" }) === seed.buildShelfSeedKey({ ...baseProfile, climate: "humid" }));
  check("color treated changes the key", k1 !== seed.buildShelfSeedKey({ ...baseProfile, color_treated: true }));

  console.log("\nRoutine items");
  const picks = [
    pick("shampoo", cand("a", 90)),
    pick("conditioner", cand("b", 85), cand("b2", 82)),
    pick("leave-in", cand("c", 88), cand("c2", 91)),
    pick("gel", null),
    pick("oil", cand("a", 80)), // same product as shampoo: should not appear twice
  ];
  const daily = [pick("leave-in", cand("d", 77), null, { category: "daily-leave-in" })];
  const routine = seed.routineItemsFromPicks(picks, daily);
  check("every category with a pick lands on the shelf, in order", routine.map((i) => i.product_id).join(",") === "a,b,c,d", routine.map((i) => i.product_id).join(","));
  check("a category with no products yet adds nothing", !routine.some((i) => i.category_slug === "gel"));
  check("items are tagged as routine picks with their category", routine.every((i) => i.shelf_source === "routine" && i.category_slug && i.routine_category));
  check("the routine's own score is carried", routine[0].compat_score === 90);
  check("daily picks keep their routine category key", routine[3].routine_category === "daily-leave-in", String(routine[3].routine_category));

  console.log("\nSuggestions");
  const used = new Set(routine.map((i) => i.product_id as string));
  const sugg = seed.suggestionItems(picks, used);
  check("only high-scoring runner-ups are suggested", sugg.every((i) => (i.compat_score ?? 0) >= 70) && sugg.length === 2, sugg.map((i) => `${i.product_id}:${i.compat_score}`).join(","));
  check("the best-scoring suggestion comes first", sugg[0].product_id === "c2", String(sugg[0]?.product_id));
  check("suggestions are tagged and never repeat a routine product", sugg.every((i) => i.shelf_source === "suggestion" && !used.has(i.product_id as string)));
  const many = Array.from({ length: 8 }, (_, n) => pick(`cat${n}`, cand(`p${n}`, 80), cand(`s${n}`, 90 - n)));
  check("at most four suggestions", seed.suggestionItems(many, new Set()).length === 4);
  const sameCat = [pick("oil", cand("o1", 80), cand("o2", 85), { budgetAlternate: cand("o3", 84) })];
  check("one suggestion per category", seed.suggestionItems(sameCat, new Set()).length === 1);
  check("a low-scoring runner-up is not suggested", seed.suggestionItems([pick("oil", cand("o1", 80), cand("o2", 55))], new Set()).length === 0);

  console.log("\nMerging and freshness");
  const stamped = seed.stampSeed([...routine, ...sugg], k1, "2026-12-10T00:00:00.000Z");
  const added: CartItem = { ...routine[0], product_id: "mine", shelf_source: "added" };
  const dupAdded: CartItem = { ...routine[1], shelf_source: "added" };
  const legacy: CartItem = { ...routine[0], product_id: "old", shelf_source: undefined };
  const merged = seed.mergeShelf([added, dupAdded, legacy], stamped);
  check("a product the person added is kept", merged.some((i) => i.product_id === "mine"));
  check("an added product the routine now picks is not duplicated", merged.filter((i) => i.product_id === routine[1].product_id).length === 1);
  check("old picker items without a source are replaced", !merged.some((i) => i.product_id === "old"));
  const now = Date.parse("2026-12-11T00:00:00.000Z");
  check("a matching, recent seed is reused", seed.isSeedCurrent(stamped, k1, now));
  check("a different profile key forces a rebuild", !seed.isSeedCurrent(stamped, seed.buildShelfSeedKey({ ...baseProfile, zip_code: "85001" }), now));
  check("a seed older than a week is rebuilt", !seed.isSeedCurrent(stamped, k1, Date.parse("2026-12-20T00:00:00.000Z")));
  check("a shelf from the old picker (no key) is rebuilt", !seed.isSeedCurrent(routine, k1, now));
  check("a shelf with only added items is rebuilt", !seed.isSeedCurrent([added], k1, now));

  console.log("\nToday and coming up");
  const sp = { curl_type: "3b", porosity: "medium", scalp_condition: null, hair_concerns: null as string[] | null, routine_focus: "natural_hair", routine_start_date: "2026-12-10" };
  const s1 = sched.buildShelfSchedule(sp, { todayIso: "2026-12-10", hasPreShampoo: false });
  check("the first day of the routine is an active day", s1.today.washType !== "rest" && s1.today.steps.length > 0, s1.today.washType);
  check("today is labeled Today with a duration", s1.today.when === "Today" && (s1.today.minutes ?? 0) > 0);
  check("upcoming shows at most three days, none of them rest days", s1.upcoming.length <= 3 && s1.upcoming.every((d) => d.washType !== "rest"));
  check("upcoming days are in date order", s1.upcoming.every((d, i) => i === 0 || d.date > s1.upcoming[i - 1].date));
  check("steps name the product category they use", s1.today.steps.some((st) => st.productCategory), JSON.stringify(s1.today.steps.map((x) => x.productCategory)));
  const s2 = sched.buildShelfSchedule(sp, { todayIso: "2026-12-10", hasPreShampoo: true });
  check("owning a pre-shampoo adds it as the first step of a wash day", s2.today.washType === "refresh" || s2.today.steps[0].productCategory === "pre-shampoo", String(s2.today.steps[0]?.productCategory));
  const s3 = sched.buildShelfSchedule(sp, { todayIso: "2026-12-10", hasPreShampoo: false });
  check("the same inputs give the same schedule", JSON.stringify(s1) === JSON.stringify(s3));
  const s4 = sched.buildShelfSchedule(sp, { todayIso: "2026-12-11", hasPreShampoo: false });
  check("tomorrow's schedule starts a day later", s4.today.date === "2026-12-11");

  console.log("\nBathroom rooms");
  const rooms = await import("@/lib/bathroomRooms");
  const fs = await import("node:fs");
  check("there are several rooms to pick from", rooms.BATHROOM_ROOMS.length >= 7);
  check("room ids are unique", new Set(rooms.BATHROOM_ROOMS.map((r) => r.id)).size === rooms.BATHROOM_ROOMS.length);
  check("every room photo and thumbnail exists", rooms.BATHROOM_ROOMS.every((r) => fs.existsSync(`public${r.src}`) && fs.existsSync(`public${r.thumb}`)));
  check("every ring sits inside its photo", rooms.BATHROOM_ROOMS.every((r) => Object.values(r.spots).every((p) => p.x > 0.05 && p.x < 0.95 && p.y > 0.05 && p.y < 0.95)));
  check("an unknown saved room falls back to the first", rooms.getRoom("nope").id === rooms.BATHROOM_ROOMS[0].id);
  const wide = rooms.fitRoom(rooms.getRoom("forest-spa"), 1280, 800);
  const tall = rooms.fitRoom(rooms.getRoom("forest-spa"), 390, 844);
  check("a tall phone scrolls sideways and covers the height", tall.scrolls && Math.abs(tall.h - 844) < 1, JSON.stringify(tall));
  check("a wide screen never leaves gaps", wide.w >= 1280 - 1 && wide.h >= 800 - 1);
  const pos = rooms.spotPosition(rooms.getRoom("hotel-suite"), "vanity", 390, 844);
  check("rings stay clear of the top buttons and the bottom bar", pos.y >= 110 && pos.y <= 844 - 150, String(pos.y));

  console.log(failed ? `\n${failed} failed` : "\nall passed");
  if (failed) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
