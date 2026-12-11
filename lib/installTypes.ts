// Canonical install methods for a style match result. Shared by the new
// install-type question, the style card badge, and the stylist brief.
export type InstallType =
  // wigs
  | "glue_tape_wig"
  | "glueless_wig"
  | "headband_wig"
  | "u_part_wig"
  | "closure_frontal_install"
  | "custom_wig"
  // weaves
  | "sew_in"
  | "quick_weave"
  // braids, twists & crochet
  | "braids_twists"
  | "crochet"
  | "no_sew"
  // extensions
  | "tape_ins"
  | "microlinks"
  | "fusion_k_tips"
  | "clip_ins"
  | "halo"
  // pieces
  | "ponytail_bun"
  | "topper"
  // who's doing it
  | "diy_at_home";

export type InstallGroup = "wigs" | "weaves" | "braids" | "extensions" | "pieces" | "other";

export const INSTALL_GROUP_LABELS: Record<InstallGroup, string> = {
  wigs: "Wigs",
  weaves: "Weaves",
  braids: "Braids, twists & crochet",
  extensions: "Extensions",
  pieces: "Pieces",
  other: "Other",
};

// Every way to wear added hair, so any look can be matched to the method
// the user actually wants (and to partner hair made for that method).
export const INSTALL_TYPE_OPTIONS: { value: InstallType; label: string; subtext?: string; group: InstallGroup }[] = [
  { value: "glue_tape_wig", label: "lace front wig", subtext: "glued or taped down - includes 360 and full lace", group: "wigs" },
  { value: "glueless_wig", label: "glueless wig", subtext: "combs, clips and an elastic band - no adhesive", group: "wigs" },
  { value: "headband_wig", label: "headband wig", subtext: "slips on in seconds - no lace, no glue", group: "wigs" },
  { value: "u_part_wig", label: "u-part or v-part wig", subtext: "blends with a little of your own hair", group: "wigs" },
  { value: "closure_frontal_install", label: "closure or frontal install", subtext: "a sewn-in or glued closure/frontal for a natural part", group: "wigs" },
  { value: "custom_wig", label: "custom wig", subtext: "i have my own wig / want a custom unit", group: "wigs" },
  { value: "sew_in", label: "sew-in", subtext: "wefts sewn onto cornrows - full or with leave-out", group: "weaves" },
  { value: "quick_weave", label: "quick weave", subtext: "wefts bonded to a protective cap - fast and short-term", group: "weaves" },
  { value: "braids_twists", label: "braids or twists with braiding hair", subtext: "box, knotless, passion or senegalese twists, individual faux locs", group: "braids" },
  { value: "crochet", label: "crochet", subtext: "hair looped through cornrows - curls, twists, faux locs", group: "braids" },
  { value: "no_sew", label: "no-sew (braid down only)", subtext: "just the cornrow base, ready for a wig", group: "braids" },
  { value: "tape_ins", label: "tape-ins", subtext: "thin wefts taped close to the scalp", group: "extensions" },
  { value: "microlinks", label: "micro-links, i-tips or beaded rows", subtext: "attached with small beads - no glue or heat", group: "extensions" },
  { value: "fusion_k_tips", label: "fusion / k-tips", subtext: "keratin bonds strand by strand - long wear", group: "extensions" },
  { value: "clip_ins", label: "clip-ins", subtext: "in and out the same day", group: "extensions" },
  { value: "halo", label: "halo", subtext: "one weft on a clear wire that sits on your head", group: "extensions" },
  { value: "ponytail_bun", label: "ponytail or bun piece", subtext: "drawstring or wrap-around", group: "pieces" },
  { value: "topper", label: "hair topper", subtext: "adds volume or coverage at the crown", group: "pieces" },
  { value: "diy_at_home", label: "i'll do it myself / at-home", group: "other" },
];

export const INSTALL_TYPE_VALUES = INSTALL_TYPE_OPTIONS.map((o) => o.value);

export function isInstallType(v: unknown): v is InstallType {
  return typeof v === "string" && (INSTALL_TYPE_VALUES as string[]).includes(v);
}

const LABEL_BY_VALUE = new Map(INSTALL_TYPE_OPTIONS.map((o) => [o.value, o.label]));

export function installTypeLabel(value: string | null | undefined): string | null {
  if (!value) return null;
  return LABEL_BY_VALUE.get(value as InstallType) ?? value.replace(/_/g, " ");
}

// The install question shows every method, grouped, with the ones that fit
// this look best pulled to the top: methods the analysis read from the
// inspo photo first, then the catalog style's own install_types.
export function groupedInstallOptions(
  recommended: (string | null | undefined)[]
): {
  best: typeof INSTALL_TYPE_OPTIONS;
  groups: { group: InstallGroup; label: string; options: typeof INSTALL_TYPE_OPTIONS }[];
} {
  const bestValues: InstallType[] = Array.from(new Set(recommended.filter(isInstallType))).filter(
    (v) => v !== "diy_at_home"
  );
  const best = bestValues.map((v) => INSTALL_TYPE_OPTIONS.find((o) => o.value === v)!);
  const order: InstallGroup[] = ["wigs", "weaves", "braids", "extensions", "pieces", "other"];
  const groups = order
    .map((group) => ({
      group,
      label: INSTALL_GROUP_LABELS[group],
      options: INSTALL_TYPE_OPTIONS.filter((o) => o.group === group && !bestValues.includes(o.value)),
    }))
    .filter((g) => g.options.length > 0);
  return { best, groups };
}
