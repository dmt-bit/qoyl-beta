// Care for the hair being ADDED to a look. Synthetic braiding hair, a heat
// resistant wig and human hair bundles all need different care, but product
// scoring only knew the wearer's own hair. This layer adds what the added hair
// needs: which product categories apply, how each product scores for that
// material, which tools are safe, and a plain-language note.
//
// Pure: no database, no network.

import type { InstallType } from "@/lib/installTypes";
import type { HairAdditionPreference } from "@/lib/hairAdditionPreference";

export type AddedHairKind = "synthetic" | "heat_resistant_synthetic" | "human";

export const KIND_LABEL: Record<AddedHairKind, string> = {
  synthetic: "synthetic hair",
  heat_resistant_synthetic: "heat resistant synthetic hair",
  human: "human hair",
};

const WIG_INSTALLS: InstallType[] = [
  "glue_tape_wig",
  "glueless_wig",
  "headband_wig",
  "u_part_wig",
  "custom_wig",
  "closure_frontal_install",
];
// Wefts and strand extensions that get washed and heat-styled like your own hair.
const WEFT_INSTALLS: InstallType[] = ["clip_ins", "sew_in", "quick_weave", "tape_ins", "microlinks", "fusion_k_tips", "halo", "topper"];
const isWeft = (c: CareContext) => c.installType != null && WEFT_INSTALLS.includes(c.installType);

/**
 * Which material the look is built on. The person's own answer wins, then the
 * hair actually matched for them, then the style's detected hair type, then
 * braiding styles default to synthetic (what braiding hair almost always is).
 * Null when no hair is being added or it genuinely cannot be told.
 */
export function resolveAddedHairKind(input: {
  addsHair: boolean;
  preference: HairAdditionPreference | null;
  matchedMaterial: string | null;
  fakeHairType: string | null;
  styleIsBraided: boolean;
}): AddedHairKind | null {
  if (!input.addsHair || input.preference === "natural_hair_only") return null;
  if (input.preference === "human_hair_only") return "human";
  if (input.preference === "synthetic_only") return "synthetic";
  if (input.preference === "heat_resistant_synthetic") return "heat_resistant_synthetic";

  const fromText = (t: string | null): AddedHairKind | null => {
    const s = (t ?? "").toLowerCase();
    if (!s) return null;
    if (s.includes("heat")) return "heat_resistant_synthetic";
    if (s.includes("human") || s.includes("remy")) return "human";
    if (s.includes("synthetic") || s.includes("kanekalon")) return "synthetic";
    return null;
  };
  return fromText(input.matchedMaterial) ?? fromText(input.fakeHairType) ?? (input.styleIsBraided ? "synthetic" : null);
}

export type CareContext = {
  installType: InstallType | null;
  styleIsBraided: boolean;
  /** The style itself needs heat tools (silk press, blowout...). */
  heatStyled: boolean;
};

const isWig = (c: CareContext) => c.installType != null && WIG_INSTALLS.includes(c.installType);

/** Adjusts the category list: drops what would harm this material, adds what it needs. */
export function applyCareCategories(categories: string[], kind: AddedHairKind | null, ctx: CareContext): string[] {
  if (!kind) return categories;
  const drop = new Set<string>();
  const add: string[] = [];

  if (kind === "synthetic") {
    // Heat products are useless on fibre that melts; styling-for-heat creams too.
    drop.add("heat-protectant");
    drop.add("blow-dry-cream");
    add.push("scalp-treatment");
    if (ctx.styleIsBraided) add.push("scalp-spray", "braid-spray");
    if (isWig(ctx) || ctx.installType === "crochet") add.push("wig-care");
  } else if (kind === "heat_resistant_synthetic") {
    add.push("scalp-treatment");
    if (ctx.styleIsBraided) add.push("scalp-spray", "braid-spray");
    if (isWig(ctx) || ctx.heatStyled) add.push("heat-protectant");
    if (isWig(ctx)) add.push("wig-care");
  } else {
    // Human hair is cared for like your own: moisture, heat protection, a clean scalp.
    add.push("leave-in", "scalp-treatment");
    if (isWig(ctx) || isWeft(ctx) || ctx.heatStyled) {
      add.push("heat-protectant");
    }
    if (isWig(ctx)) add.push("wig-care");
  }

  const kept = categories.filter((c) => !drop.has(c));
  return Array.from(new Set([...kept, ...add])).slice(0, 14);
}

const has = (name: string, words: RegExp) => words.test(name.toLowerCase());

const SYNTHETIC_SAFE = /braid spray|braiding spray|scalp|itch|tea tree|mist|mousse|foam|wig|synthetic|lightweight|dry shampoo|sheen spray/;
const HEAT_PRODUCT = /heat protect|thermal|flat iron|blow.?dry|hot oil|heat shield/;
const HEAVY_RESIDUE = /butter|pomade|wax|grease|balm|pudding|heavy/;
const NEEDS_ABSORPTION = /protein|keratin|bond|repair|strengthen|deep condition|hair mask|growth/;

export type MaterialModifier = { delta: number; reason: string | null };

/**
 * How much a product helps or hurts the added hair. Positive for care the
 * material needs, negative for products that harm or are wasted on it.
 * Magnitudes sit beside the existing score modifiers (a score is 0 to 100).
 */
export function materialModifier(
  kind: AddedHairKind | null,
  p: { productName: string; categorySlug: string },
  ctx: CareContext
): MaterialModifier {
  if (!kind) return { delta: 0, reason: null };
  const name = p.productName;

  if (kind === "synthetic" || kind === "heat_resistant_synthetic") {
    const label = kind === "synthetic" ? "synthetic hair" : "heat resistant synthetic hair";
    let delta = 0;
    let reason: string | null = null;
    if (has(name, SYNTHETIC_SAFE)) {
      delta += 14;
      reason = `Light, scalp-friendly care for ${label}`;
    }
    if (has(name, HEAT_PRODUCT)) {
      if (kind === "synthetic") delta -= 30;
      else {
        delta += 8;
        reason = reason ?? "Protects heat resistant hair under low heat";
      }
    }
    if (has(name, HEAVY_RESIDUE)) delta -= 12;
    if (has(name, NEEDS_ABSORPTION)) delta -= 8;
    if (p.categorySlug === "heat-protectant" && kind === "synthetic") delta -= 30;
    return { delta, reason };
  }

  // Human hair
  let delta = 0;
  let reason: string | null = null;
  if (has(name, HEAT_PRODUCT) && (ctx.heatStyled || isWig(ctx) || isWeft(ctx))) {
    delta += 10;
    reason = "Protects human hair from heat tools";
  }
  if (has(name, /moistur|hydrat|leave.?in|detangl|conditioner/)) {
    delta += 6;
    reason = reason ?? "Keeps human hair moisturized";
  }
  if (isWig(ctx) && has(name, /wig/)) {
    delta += 8;
    reason = reason ?? "Made for wear and care of wigs";
  }
  return { delta, reason };
}

/** Heat tools are removed from the tool list when the added hair would melt. */
export function toolIsHeatTool(name: string): boolean {
  return /flat iron|curling iron|curler|blow.?dry|hot comb|diffuser|hair dryer|straighten|heat/i.test(name);
}
export function toolsSafeForHair<T extends { name: string }>(tools: T[], kind: AddedHairKind | null): T[] {
  return kind === "synthetic" ? tools.filter((t) => !toolIsHeatTool(t.name)) : tools;
}

export function careNote(kind: AddedHairKind | null): string | null {
  if (kind === "synthetic") {
    return "Your look uses synthetic hair. It cannot take heat and does not absorb treatments, so we left out heat protectants and picked light products: a scalp or braid spray, gentle cleansing for your scalp, and light moisture for your own hair underneath.";
  }
  if (kind === "heat_resistant_synthetic") {
    return "Your look uses heat resistant synthetic hair. It can take low heat (under 350°F) with a protectant, but heavy butters and oils build up on the fibre, so we picked lighter products and scalp care.";
  }
  if (kind === "human") {
    return "Your look uses human hair, so it is cared for like your own: moisture, a heat protectant before any heat tools, and a clean scalp.";
  }
  return null;
}

/** Items that carry a material-specific reason are the care picks the cart must not lose. */
export function isCarePick(item: { hairCareReason?: string | null }): boolean {
  return Boolean(item.hairCareReason);
}
