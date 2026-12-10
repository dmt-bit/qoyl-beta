// How well a piece of added hair (braiding hair, a wig, clip-ins...) fits one
// person's style. One scorer for both real seller listings and the built-in
// sample hair, so the two are judged the same way and always come with the
// plain-language reasons shown to the customer.
//
// Pure: no database, no network.

import type { HairAdditionPreference } from "@/lib/hairAdditionPreference";

export type HairMaterial = "human" | "synthetic" | "heat_resistant_synthetic";

export type HairFitContext = {
  styleName: string;
  hairPreference: HairAdditionPreference | null;
  curlType: string | null;
  /** Result of hairColorFamily() for the person's hair color, if known. */
  colorFamily: string | null;
  /** Human label for the pack-count length bucket, e.g. "waist length". */
  lengthLabel: string;
  /** True when the install is a wig, where heat styling matters more. */
  isWigInstall: boolean;
};

export type HairFitAttrs = {
  /** The style is listed by name for this product. */
  styleExact: boolean;
  /** Listed as working for "all styles" only. */
  styleWildcard: boolean;
  material: HairMaterial | null;
  canHeatStyle: boolean;
  blendsWithCurlTypes: string[];
  /** Best color for this person and how well it matches (0 to 100), if any. */
  colorMatch: { color: string; quality: number } | null;
  packs: number | null;
  /** Lower is better, 1 to 10. */
  shedRating: number | null;
  /** Short selling points such as "Pre-stretched". Only real facts. */
  features: string[];
};

export type HairFit = {
  /** 0 to 100: share of the factors that apply to this person that this hair meets. */
  score: number;
  label: "Best match" | "Good match" | "Okay match";
  reasons: string[];
};

const MATERIAL_LABEL: Record<HairMaterial, string> = {
  human: "human hair",
  synthetic: "synthetic hair",
  heat_resistant_synthetic: "heat resistant synthetic hair",
};

const PREFERENCE_MATERIAL: Partial<Record<HairAdditionPreference, HairMaterial>> = {
  human_hair_only: "human",
  synthetic_only: "synthetic",
  heat_resistant_synthetic: "heat_resistant_synthetic",
};

const curlFamily = (c: string) => c.trim().toLowerCase().replace(/[^0-9]/g, "");

export function scoreHairFit(attrs: HairFitAttrs, ctx: HairFitContext): HairFit {
  let raw = 0;
  let max = 0;
  const reasons: { weight: number; text: string }[] = [];
  const add = (weight: number, earned: number, text?: string) => {
    max += weight;
    raw += earned;
    if (text && earned > 0) reasons.push({ weight: earned, text });
  };

  // Style: made for this style beats a hair that is listed as "works with everything".
  add(25, attrs.styleExact ? 25 : attrs.styleWildcard ? 6 : 0, attrs.styleExact ? `Made for ${ctx.styleName.toLowerCase()}` : "Works across most styles");

  // Material the person asked for.
  const wanted = ctx.hairPreference ? PREFERENCE_MATERIAL[ctx.hairPreference] : undefined;
  if (wanted) {
    const met = attrs.material === wanted;
    add(15, met ? 15 : 0, `${cap(MATERIAL_LABEL[wanted])}, as you prefer`);
  }

  // Heat styling matters when they asked for heat resistant hair or are getting a wig.
  if (ctx.hairPreference === "heat_resistant_synthetic" || ctx.isWigInstall) {
    add(10, attrs.canHeatStyle ? 10 : 0, "Safe to style with heat");
  }

  // Blends with the person's own curl pattern.
  if (ctx.curlType) {
    const own = curlFamily(ctx.curlType);
    const exact = attrs.blendsWithCurlTypes.some((t) => curlFamily(t) === own);
    const sameFamily = !exact && attrs.blendsWithCurlTypes.some((t) => curlFamily(t).charAt(0) === own.charAt(0));
    add(20, exact ? 20 : sameFamily ? 8 : 0, exact ? `Blends with ${ctx.curlType.toLowerCase()} texture` : `Blends with similar texture to ${ctx.curlType.toLowerCase()}`);
  }

  // Color: scaled from the 0 to 100 color_compatibility score.
  if (ctx.colorFamily) {
    const q = attrs.colorMatch ? Math.max(0, Math.min(100, attrs.colorMatch.quality)) : 0;
    add(30, Math.round((q / 100) * 30), attrs.colorMatch ? `Color ${attrs.colorMatch.color} suits your ${ctx.colorFamily.replace("_", " ")} hair` : undefined);
  }

  // Shedding: nobody wants a trail of fibre.
  if (attrs.shedRating != null) {
    const earned = attrs.shedRating <= 2 ? 6 : attrs.shedRating <= 4 ? 3 : attrs.shedRating >= 7 ? -4 : 0;
    add(6, Math.max(0, earned), attrs.shedRating <= 2 ? "Low shedding" : undefined);
    raw += Math.min(0, earned);
  }

  // Pack count for their length, when known.
  const packText = attrs.packs != null ? `${attrs.packs} ${attrs.packs === 1 ? "pack" : "packs"} for ${ctx.lengthLabel}` : null;

  const score = max > 0 ? Math.max(0, Math.min(100, Math.round((raw / max) * 100))) : 0;
  // The four strongest reasons, then the pack count (always kept: it is what the
  // person has to buy), then seller selling points if there is still room.
  const ordered = reasons.sort((a, b) => b.weight - a.weight).slice(0, 4).map((r) => r.text);
  if (packText) ordered.push(packText);
  for (const f of attrs.features) if (ordered.length < 5) ordered.push(f);

  return {
    score,
    label: score >= 80 ? "Best match" : score >= 60 ? "Good match" : "Okay match",
    reasons: ordered.slice(0, 5),
  };
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
