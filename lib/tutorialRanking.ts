// Picks tutorials that fit THIS look: the style, how it is installed, the
// person's texture and the kind of hair they are adding. Replaces matching on
// any single word of the style name, which let a "wash and go" video answer a
// box braids look. Pure: no database, no network.

import type { InstallType } from "@/lib/installTypes";
import type { HairAdditionPreference } from "@/lib/hairAdditionPreference";

export type TutorialContext = {
  styleName: string;
  installType: InstallType | null;
  curlType: string | null;
  hairPreference: HairAdditionPreference | null;
};

export type TutorialFit = { fit_score: number; why: string[] };

const STOP = new Set(["style", "styles", "hair", "with", "and", "the", "for", "a", "of", "look"]);

const INSTALL_TERMS: Record<InstallType, { label: string; terms: string[] }> = {
  sew_in: { label: "sew-in", terms: ["sew in", "sew-in", "sewin", "weave"] },
  glue_tape_wig: { label: "lace wig", terms: ["lace front", "glue", "tape", "adhesive", "wig install", "360", "full lace"] },
  u_part_wig: { label: "u-part wig", terms: ["u part", "u-part", "upart", "v part", "v-part"] },
  glueless_wig: { label: "glueless wig", terms: ["glueless"] },
  headband_wig: { label: "headband wig", terms: ["headband wig"] },
  quick_weave: { label: "quick weave", terms: ["quick weave", "quickweave"] },
  braids_twists: { label: "braids", terms: ["braiding hair", "box braids", "knotless", "twists", "faux locs", "braids"] },
  tape_ins: { label: "tape-ins", terms: ["tape in", "tape-in", "tape ins", "tape-ins"] },
  microlinks: { label: "micro-links", terms: ["micro link", "microlink", "i tip", "i-tip", "beaded row", "beaded weft", "nbr"] },
  fusion_k_tips: { label: "k-tips", terms: ["k tip", "k-tip", "fusion", "keratin bond"] },
  halo: { label: "halo", terms: ["halo"] },
  ponytail_bun: { label: "ponytail", terms: ["ponytail", "drawstring", "bun"] },
  topper: { label: "topper", terms: ["topper", "hair piece"] },
  closure_frontal_install: { label: "closure or frontal", terms: ["frontal", "closure"] },
  clip_ins: { label: "clip-ins", terms: ["clip in", "clip-in", "clip ins", "clip-ins"] },
  crochet: { label: "crochet", terms: ["crochet"] },
  no_sew: { label: "braid-down", terms: ["braid down", "braid-down", "no sew", "no-sew"] },
  custom_wig: { label: "wig", terms: ["wig", "custom unit", "unit"] },
  diy_at_home: { label: "at home", terms: ["diy", "at home", "beginner", "step by step", "step-by-step", "yourself"] },
};

const HAIR_KIND_TERMS: Partial<Record<HairAdditionPreference, { label: string; terms: string[] }>> = {
  human_hair_only: { label: "human hair", terms: ["human hair", "100% human", "remy"] },
  synthetic_only: { label: "synthetic hair", terms: ["synthetic", "kanekalon", "braiding hair", "pre-stretched", "pre stretched", "x-pression", "expression"] },
  heat_resistant_synthetic: { label: "heat resistant hair", terms: ["heat resistant", "heat-resistant", "synthetic"] },
};

const TECHNIQUE_TERMS = ["tutorial", "how to", "step by step", "step-by-step", "beginner", "for beginners"];
const NOISE_TERMS = ["reaction", "review", "haul", "unboxing", "vlog", "grwm", "storytime", "asmr", "#shorts", "shorts", "get ready with me", "mukbang"];

function normalize(t: string): string {
  return ` ${t.toLowerCase().replace(/[^a-z0-9#%+\- ]+/g, " ").replace(/\s+/g, " ").trim()} `;
}

function styleTokens(styleName: string): string[] {
  return normalize(styleName)
    .trim()
    .split(" ")
    .filter((w) => w.length > 2 && !STOP.has(w));
}

const has = (hay: string, term: string) => hay.includes(` ${term.toLowerCase()} `) || hay.includes(term.toLowerCase());

/** The query sent to YouTube: always names the style, then adds only what changes the technique. */
export function buildTutorialQuery(ctx: TutorialContext): string {
  const parts: string[] = [ctx.styleName];
  const install = ctx.installType;
  // Wigs, sew-ins, clip-ins and crochet change how the style is done. At-home and
  // braid-down installs are just the style itself.
  if (install && install !== "diy_at_home" && install !== "no_sew") {
    const w = INSTALL_TERMS[install].label;
    if (!normalize(ctx.styleName).includes(` ${w.split(" ")[0]} `)) parts.push(w, "install");
  }
  const kind = ctx.hairPreference ? HAIR_KIND_TERMS[ctx.hairPreference] : undefined;
  if (kind && ctx.hairPreference === "human_hair_only") parts.push("human hair");
  parts.push("tutorial");
  if (ctx.curlType) parts.push(`${ctx.curlType} hair`);
  else parts.push("hair");
  return parts.join(" ");
}

export function scoreTutorialText(text: string, ctx: TutorialContext): TutorialFit {
  const hay = normalize(text);
  let score = 0;
  const why: string[] = [];

  const phrase = normalize(ctx.styleName).trim();
  const tokens = styleTokens(ctx.styleName);
  if (phrase && hay.includes(` ${phrase} `)) {
    score += 40;
    why.push(`Covers ${ctx.styleName.toLowerCase()}`);
  } else {
    const hits = tokens.filter((t) => hay.includes(t)).length;
    if (hits > 0) {
      score += Math.min(36, hits * 12);
      // A lone shared word ("twist") is weak: say so by not listing it as a reason.
      if (tokens.length > 0 && hits === tokens.length) why.push(`Covers ${ctx.styleName.toLowerCase()}`);
    }
  }

  if (ctx.installType) {
    const spec = INSTALL_TERMS[ctx.installType];
    if (spec.terms.some((t) => has(hay, t))) {
      score += 15;
      why.push(`Shows the ${spec.label} install`);
    }
  }

  const kind = ctx.hairPreference ? HAIR_KIND_TERMS[ctx.hairPreference] : undefined;
  if (kind && kind.terms.some((t) => has(hay, t))) {
    score += 8;
    why.push(`Uses ${kind.label}`);
  }

  if (ctx.curlType && has(hay, ctx.curlType.toLowerCase())) {
    score += 8;
    why.push(`For ${ctx.curlType.toLowerCase()} hair`);
  }

  if (TECHNIQUE_TERMS.some((t) => has(hay, t))) score += 6;
  if (NOISE_TERMS.some((t) => has(hay, t))) score -= 25;

  return { fit_score: Math.max(0, Math.min(100, score)), why };
}

type PostLike = { title: string; category?: string | null; excerpt?: string | null; hair_type?: string | null };

/** Internal tutorials. A hair-type match alone no longer counts; the style or the install must show up. */
export function rankPosts<T extends PostLike>(
  posts: T[],
  ctx: TutorialContext,
  hairTypeFamily: string | null,
  limit = 6
): (T & TutorialFit)[] {
  const out: (T & TutorialFit)[] = [];
  for (const p of posts) {
    const fit = scoreTutorialText(`${p.title} ${p.category ?? ""} ${p.excerpt ?? ""}`, ctx);
    const familyMatch = hairTypeFamily != null && (p.hair_type === hairTypeFamily || p.hair_type === "all");
    const score = fit.fit_score + (familyMatch ? 6 : 0);
    const why = familyMatch && p.hair_type !== "all" ? [...fit.why, `Made for ${hairTypeFamily} hair`] : fit.why;
    if (fit.fit_score >= 15) out.push({ ...p, fit_score: Math.min(100, score), why });
  }
  return out.sort((a, b) => b.fit_score - a.fit_score).slice(0, limit);
}

type VideoLike = { title: string; channelTitle?: string };

/** YouTube results: reordered so the video that matches the style and install comes first. */
export function rankVideos<T extends VideoLike>(videos: T[], ctx: TutorialContext, limit = 6): (T & TutorialFit)[] {
  return videos
    .map((v, i) => ({ v, i, fit: scoreTutorialText(`${v.title}`, ctx) }))
    .sort((a, b) => b.fit.fit_score - a.fit.fit_score || a.i - b.i)
    .slice(0, limit)
    .map(({ v, fit }) => ({ ...v, ...fit }));
}
