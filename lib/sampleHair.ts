// Built-in SAMPLE hair. It stands in for hair seller listings until real
// sellers have listed matches, so Style Match can show a complete look
// (photo, hair with pack counts, products, tools, tutorial) end to end.
//
// Everything here is clearly a sample: the brand is fictional, names start with
// "Sample", and nothing in this file can be paid for (see SAMPLE_HAIR_PURCHASABLE).
// Real seller listings always win; samples only appear when none match.

import type { InstallType } from "@/lib/installTypes";
import type { HairMaterial } from "@/lib/hairFit";

/**
 * Whether a customer can be charged for sample hair. Keep false: the hair does
 * not exist yet, so checkout lists it but charges nothing for it. Demo orders
 * (partner walkthroughs) never charge anything regardless.
 */
export const SAMPLE_HAIR_PURCHASABLE = false;

export const SAMPLE_BRAND = "Sample Hair Co.";

export type SampleHairKind = "braiding" | "twist" | "crochet" | "locs" | "marley" | "wig" | "clip_ins" | "bundles" | "ponytail";

export type SampleHairProduct = {
  id: string;
  name: string;
  kind: SampleHairKind;
  material: HairMaterial;
  /** Lowercase words looked for in the style name. Empty means any style of this kind's installs. */
  styleWords: string[];
  /** Install types this hair is the natural choice for. */
  installTypes: InstallType[];
  blendsWithCurlTypes: string[];
  colors: string[];
  pricePerPackUsd: number;
  /** Packs for each length bucket used by the matcher. */
  packsByLength: { shoulder: number; bra_strap: number; waist: number; hip: number };
  canHeatStyle: boolean;
  shedRating: number;
  features: string[];
  /** What the customer gets, in one line. */
  blurb: string;
};

const ALL_CURLS = ["3a", "3b", "3c", "4a", "4b", "4c"];
const BRAID_COLORS = ["1", "1B", "2", "4", "27", "30", "350", "613"];

export const SAMPLE_HAIR: SampleHairProduct[] = [
  {
    id: "sample-prestretched-braiding",
    name: "Sample Pre-Stretched Braiding Hair",
    kind: "braiding",
    material: "synthetic",
    styleWords: ["box braid", "knotless", "braid", "cornrow", "fulani", "feed-in", "feed in", "stitch"],
    installTypes: ["diy_at_home", "no_sew"],
    blendsWithCurlTypes: ALL_CURLS,
    colors: BRAID_COLORS,
    pricePerPackUsd: 6.5,
    packsByLength: { shoulder: 4, bra_strap: 5, waist: 7, hip: 8 },
    canHeatStyle: false,
    shedRating: 1,
    features: ["Pre-stretched for a faster install", "Hot water seal for tidy ends"],
    blurb: "Pre-stretched synthetic braiding hair",
  },
  {
    id: "sample-itchfree-braiding",
    name: "Sample Itch-Free Braiding Hair",
    kind: "braiding",
    material: "synthetic",
    styleWords: ["box braid", "knotless", "braid", "senegalese", "twist"],
    installTypes: ["diy_at_home", "no_sew"],
    blendsWithCurlTypes: ["4a", "4b", "4c", "3c"],
    colors: ["1", "1B", "2", "4", "30", "350"],
    pricePerPackUsd: 7.25,
    packsByLength: { shoulder: 4, bra_strap: 6, waist: 8, hip: 9 },
    canHeatStyle: false,
    shedRating: 2,
    features: ["Itch-free for sensitive scalps"],
    blurb: "Soft, itch-free braiding hair for sensitive scalps",
  },
  {
    id: "sample-passion-twist",
    name: "Sample Passion Twist Hair",
    kind: "twist",
    material: "synthetic",
    styleWords: ["passion", "spring twist", "twist", "bohemian twist", "water wave"],
    installTypes: ["diy_at_home", "crochet"],
    blendsWithCurlTypes: ALL_CURLS,
    colors: ["1", "1B", "2", "4", "27", "30", "350", "613"],
    pricePerPackUsd: 6.99,
    packsByLength: { shoulder: 5, bra_strap: 6, waist: 7, hip: 8 },
    canHeatStyle: false,
    shedRating: 2,
    features: ["Lightweight with a soft, wavy finish"],
    blurb: "Wavy pre-looped hair for passion and spring twists",
  },
  {
    id: "sample-marley-twist",
    name: "Sample Marley Twist Hair",
    kind: "marley",
    material: "synthetic",
    styleWords: ["marley", "kinky twist", "havana", "faux loc"],
    installTypes: ["diy_at_home", "crochet"],
    blendsWithCurlTypes: ["4a", "4b", "4c"],
    colors: ["1", "1B", "2", "4", "30", "350"],
    pricePerPackUsd: 5.99,
    packsByLength: { shoulder: 4, bra_strap: 5, waist: 6, hip: 7 },
    canHeatStyle: false,
    shedRating: 3,
    features: ["Textured to blend with coily hair"],
    blurb: "Kinky-textured marley hair that grips natural coils",
  },
  {
    id: "sample-crochet-box-braids",
    name: "Sample Pre-Looped Crochet Braids",
    kind: "crochet",
    material: "synthetic",
    styleWords: ["crochet"],
    installTypes: ["crochet"],
    blendsWithCurlTypes: ALL_CURLS,
    colors: ["1", "1B", "2", "4", "30", "350"],
    pricePerPackUsd: 5.99,
    packsByLength: { shoulder: 5, bra_strap: 6, waist: 7, hip: 8 },
    canHeatStyle: false,
    shedRating: 2,
    features: ["Pre-looped for a quick crochet install"],
    blurb: "Pre-looped hair for a one-day crochet install",
  },
  {
    id: "sample-faux-locs",
    name: "Sample Butterfly Faux Locs Hair",
    kind: "locs",
    material: "synthetic",
    styleWords: ["loc", "butterfly", "goddess", "faux loc", "distressed"],
    installTypes: ["diy_at_home", "crochet"],
    blendsWithCurlTypes: ["4a", "4b", "4c", "3c"],
    colors: ["1", "1B", "2", "4", "27", "30", "350"],
    pricePerPackUsd: 8.99,
    packsByLength: { shoulder: 5, bra_strap: 6, waist: 7, hip: 9 },
    canHeatStyle: false,
    shedRating: 2,
    features: ["Pre-made wraps with curly ends"],
    blurb: "Soft pre-wrapped locs with curly ends",
  },
  {
    id: "sample-human-braiding-bulk",
    name: "Sample Human Hair Braiding Bulk",
    kind: "braiding",
    material: "human",
    styleWords: ["boho", "goddess", "knotless", "braid", "twist", "loc"],
    installTypes: ["diy_at_home", "no_sew"],
    blendsWithCurlTypes: ALL_CURLS,
    colors: ["1B", "2", "4", "27", "30", "350"],
    pricePerPackUsd: 34,
    packsByLength: { shoulder: 2, bra_strap: 3, waist: 4, hip: 5 },
    canHeatStyle: true,
    shedRating: 1,
    features: ["Can be curled, colored and reused"],
    blurb: "Soft human hair bulk for boho and goddess braids",
  },
  {
    id: "sample-human-bundles",
    name: "Sample Human Hair Bundles",
    kind: "bundles",
    material: "human",
    styleWords: ["sew-in", "sew in", "weave", "quick weave", "bundle", "bob", "straight", "curly", "body wave"],
    installTypes: ["sew_in", "closure_frontal_install"],
    blendsWithCurlTypes: ["3a", "3b", "3c", "4a"],
    colors: ["1B", "2", "4", "27", "30", "613"],
    pricePerPackUsd: 45,
    packsByLength: { shoulder: 2, bra_strap: 3, waist: 3, hip: 4 },
    canHeatStyle: true,
    shedRating: 1,
    features: ["Full bundles that can be dyed and heat styled"],
    blurb: "Human hair bundles for a sew-in",
  },
  {
    id: "sample-hd-lace-wig",
    name: "Sample Curly HD Lace Wig",
    kind: "wig",
    material: "human",
    styleWords: ["wig", "lace", "frontal", "closure", "curly", "wavy", "body wave", "straight"],
    installTypes: ["glue_tape_wig", "u_part_wig", "closure_frontal_install", "custom_wig"],
    blendsWithCurlTypes: ["3b", "3c", "4a", "4b"],
    colors: ["1B", "2", "4", "30", "613"],
    pricePerPackUsd: 129,
    packsByLength: { shoulder: 1, bra_strap: 1, waist: 1, hip: 1 },
    canHeatStyle: true,
    shedRating: 1,
    features: ["Melts into skin with an HD lace front"],
    blurb: "Human hair wig with an HD lace front",
  },
  {
    id: "sample-heat-resistant-wig",
    name: "Sample Heat-Resistant Synthetic Wig",
    kind: "wig",
    material: "heat_resistant_synthetic",
    styleWords: ["wig", "bob", "curly", "wavy", "straight", "lace"],
    installTypes: ["glue_tape_wig", "u_part_wig", "custom_wig"],
    blendsWithCurlTypes: ["3a", "3b", "3c", "4a"],
    colors: ["1", "1B", "2", "4", "30", "350"],
    pricePerPackUsd: 59,
    packsByLength: { shoulder: 1, bra_strap: 1, waist: 1, hip: 1 },
    canHeatStyle: true,
    shedRating: 2,
    features: ["Holds a style through washes"],
    blurb: "Budget-friendly wig that tolerates heat tools",
  },
  {
    id: "sample-clip-ins",
    name: "Sample Clip-In Extensions Set",
    kind: "clip_ins",
    material: "human",
    styleWords: ["clip", "volume", "length", "curly", "wash and go", "twist out", "braid out", "blowout"],
    installTypes: ["clip_ins"],
    blendsWithCurlTypes: ["3a", "3b", "3c", "4a", "4b"],
    colors: ["1B", "2", "4", "27", "30"],
    pricePerPackUsd: 89,
    packsByLength: { shoulder: 1, bra_strap: 1, waist: 1, hip: 2 },
    canHeatStyle: true,
    shedRating: 1,
    features: ["No sew or glue: clip in and go"],
    blurb: "A 7-piece human hair clip-in set",
  },
  {
    id: "sample-drawstring-ponytail",
    name: "Sample Curly Drawstring Ponytail",
    kind: "ponytail",
    material: "synthetic",
    styleWords: ["ponytail", "puff", "pony", "updo", "bun"],
    installTypes: ["clip_ins", "diy_at_home"],
    blendsWithCurlTypes: ["3c", "4a", "4b", "4c"],
    colors: ["1", "1B", "2", "4", "30"],
    pricePerPackUsd: 24,
    packsByLength: { shoulder: 1, bra_strap: 1, waist: 1, hip: 1 },
    canHeatStyle: false,
    shedRating: 3,
    features: ["Secures in under a minute"],
    blurb: "A curly drawstring ponytail you can add in seconds",
  },
];

// The kind of sample hair that is the natural fit for each install. Other kinds
// (a ponytail, say) only join when the style name asks for them.
const PRIMARY_KINDS: Partial<Record<InstallType, SampleHairKind[]>> = {
  sew_in: ["bundles"],
  quick_weave: ["bundles"],
  ponytail_bun: ["ponytail"],
  glue_tape_wig: ["wig"],
  glueless_wig: ["wig"],
  headband_wig: ["wig"],
  u_part_wig: ["wig"],
  custom_wig: ["wig"],
  closure_frontal_install: ["wig", "bundles"],
  clip_ins: ["clip_ins"],
  crochet: ["crochet"],
};

const WIG_INSTALLS: InstallType[] = [
  "glue_tape_wig",
  "glueless_wig",
  "headband_wig",
  "u_part_wig",
  "custom_wig",
  "closure_frontal_install",
];

export function isWigInstall(installType: InstallType | null): boolean {
  return installType != null && WIG_INSTALLS.includes(installType);
}

/** Does this sample suit the style name and the install the person chose? */
export function sampleSuitsStyle(p: SampleHairProduct, styleName: string, installType: InstallType | null): {
  exact: boolean;
  eligible: boolean;
} {
  const style = styleName.toLowerCase();
  const wordHit = p.styleWords.some((w) => style.includes(w));
  // A sample made for the same kind of install counts too (a wig sample
  // tagged for lace fronts suits a glueless or headband wig just as well).
  const installHit =
    installType != null &&
    (p.installTypes.includes(installType) || (PRIMARY_KINDS[installType] ?? []).includes(p.kind));
  // A chosen install narrows the field: wigs only get wig hair, clip-ins get clip-ins.
  if (installType && (isWigInstall(installType) || installType === "clip_ins" || installType === "sew_in" || installType === "quick_weave" || installType === "ponytail_bun" || installType === "crochet")) {
    const primary = (PRIMARY_KINDS[installType] ?? []).includes(p.kind);
    return { exact: installHit && wordHit, eligible: installHit && (primary || wordHit) };
  }
  // Otherwise the style name decides, and wigs and bundles stay out of braid styles.
  const isBraidyStyle = /braid|twist|loc|cornrow|marley|crochet/.test(style);
  const noisyKind = p.kind === "wig" || p.kind === "bundles" || p.kind === "clip_ins";
  if (isBraidyStyle && noisyKind) return { exact: false, eligible: false };
  return { exact: wordHit, eligible: wordHit };
}

/** True for sample hair, whether or not the client kept the is_sample flag. */
export function isSampleItem(item: { is_sample?: boolean; product_id?: string | null }): boolean {
  return item.is_sample === true || (typeof item.product_id === "string" && item.product_id.startsWith("sample-"));
}
