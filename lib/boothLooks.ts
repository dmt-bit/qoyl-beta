// The photobooth menu: 36 looks and 18 colors, plus what each one implies for
// the try-on and for the cart a person gets after the booth.
//
// Customers pick a look and a color by vibe. They never see install methods.
// Behind the screen each look carries a default way to wear it (wig, braids,
// piece) so the cart can show hair and care straight away, and a try-on prompt
// for the hair-change model. The person can switch to "Add hair" or "My hair"
// on the phone.
//
// Pure data: no database, no network. Real category slugs only (see
// lib/productCategories.ts and supabase/add_tool_accessory_categories.sql).

import type { InstallType } from "@/lib/installTypes";

export type BoothVibe =
  | "sleek-and-sharp"
  | "big-and-bouncy"
  | "braids-and-twists"
  | "short-and-daring"
  | "play-and-updos"
  | "main-character";

export const BOOTH_VIBES: { id: BoothVibe; label: string }[] = [
  { id: "sleek-and-sharp", label: "Sleek and sharp" },
  { id: "big-and-bouncy", label: "Big and bouncy" },
  { id: "braids-and-twists", label: "Braids and twists" },
  { id: "short-and-daring", label: "Short and daring" },
  { id: "play-and-updos", label: "Play and updos" },
  { id: "main-character", label: "Main character" },
];

export type BoothHairKind = "human" | "synthetic" | "heat_resistant_synthetic";
export type BoothLength = "shoulder" | "bra_strap" | "waist" | "hip";

export type BoothLook = {
  id: string;
  vibe: BoothVibe;
  name: string;
  note: string;
  /**
   * Text for the hair-change model. `{color}` is replaced with a color's
   * promptPhrase, or with "natural" for Keep my color. Describes the hair only,
   * never the person.
   */
  tryOnPrompt: string;
  /** Default way to wear it on the phone cart (the Wig tab unless the look is braids or a piece). */
  defaultInstall: InstallType;
  hairKind: BoothHairKind;
  length: BoothLength;
  /** Needs heat tools (silk press, blowout, waves). Drives heat protectant and tool picks. */
  heat: boolean;
  /**
   * Care categories this look needs, first = most important. Real
   * catalog_products category slugs only.
   */
  careCategories: string[];
  /** Tool names from lib/toolsData.ts, plus a few it does not list yet (edge brush, afro pick, crochet needle, hair crimper). */
  tools: string[];
  /** Small extras for the look (beads, pins, ties). Shown as accessories. */
  accessories: string[];
};

export const BOOTH_LOOKS: BoothLook[] = [
  // Sleek and sharp
  { id: "razor-sharp-bob", vibe: "sleek-and-sharp", name: "Razor-sharp bob", note: "Chin-length, blunt, mirror shine",
    tryOnPrompt: "a razor-sharp chin-length bob in {color}, blunt cut, pin straight, mirror shine, centered part",
    defaultInstall: "glueless_wig", hairKind: "human", length: "shoulder", heat: true,
    careCategories: ["heat-protectant", "shine-finishing", "styler"], tools: ["Flat Iron"], accessories: [] },
  { id: "sleek-middle-part-30", vibe: "sleek-and-sharp", name: "30-inch sleek middle part", note: "Waist-length and bone straight",
    tryOnPrompt: "very long 30-inch bone straight hair in {color}, sleek center part, falling past the waist, glossy",
    defaultInstall: "glueless_wig", hairKind: "human", length: "hip", heat: true,
    careCategories: ["heat-protectant", "shine-finishing", "detangler"], tools: ["Flat Iron"], accessories: [] },
  { id: "blunt-collarbone-lob", vibe: "sleek-and-sharp", name: "Blunt collarbone lob", note: "A clean line just past the jaw",
    tryOnPrompt: "a blunt collarbone-length lob in {color}, straight, one clean length, smooth and polished",
    defaultInstall: "glueless_wig", hairKind: "human", length: "shoulder", heat: true,
    careCategories: ["heat-protectant", "shine-finishing", "styler"], tools: ["Flat Iron"], accessories: [] },
  { id: "glass-hair", vibe: "sleek-and-sharp", name: "Glass hair", note: "Ultra-smooth, high shine",
    tryOnPrompt: "ultra-smooth glass hair in {color}, shoulder to mid-back length, perfectly straight, extremely glossy mirror shine",
    defaultInstall: "glueless_wig", hairKind: "human", length: "bra_strap", heat: true,
    careCategories: ["heat-protectant", "shine-finishing", "oil"], tools: ["Flat Iron"], accessories: [] },
  { id: "slick-high-ponytail", vibe: "sleek-and-sharp", name: "Slick high ponytail", note: "Snatched and swingy",
    tryOnPrompt: "a slicked-back high ponytail in {color}, edges laid smooth, long straight swinging tail, very high on the crown",
    defaultInstall: "ponytail_bun", hairKind: "synthetic", length: "bra_strap", heat: false,
    careCategories: ["gel", "styler", "hairspray"], tools: ["edge brush"], accessories: ["hair ties"] },
  { id: "sleek-top-knot", vibe: "sleek-and-sharp", name: "Sleek top knot", note: "Tight, tall and polished",
    tryOnPrompt: "a tight sleek top knot bun in {color}, perched high on the crown, edges slicked back and smooth",
    defaultInstall: "ponytail_bun", hairKind: "synthetic", length: "shoulder", heat: false,
    careCategories: ["gel", "styler", "hairspray"], tools: ["edge brush"], accessories: ["hair pins"] },

  // Big and bouncy
  { id: "bombshell-curls", vibe: "big-and-bouncy", name: "Bombshell curls", note: "Glam, brushed-out volume",
    tryOnPrompt: "glamorous bombshell curls in {color}, big bouncy brushed-out volume, shoulder to mid-back length, side part",
    defaultInstall: "glueless_wig", hairKind: "human", length: "bra_strap", heat: true,
    careCategories: ["heat-protectant", "mousse", "hairspray"], tools: ["Curling Iron or Wand"], accessories: [] },
  { id: "big-blowout", vibe: "big-and-bouncy", name: "Big blowout", note: "Full, bouncy, movie-night hair",
    tryOnPrompt: "a big voluminous salon blowout in {color}, full bouncy body with flipped-out ends, shoulder-length or longer",
    defaultInstall: "clip_ins", hairKind: "human", length: "bra_strap", heat: true,
    careCategories: ["volumizing", "heat-protectant", "mousse"], tools: ["Blow Dryer"], accessories: [] },
  { id: "voluminous-afro", vibe: "big-and-bouncy", name: "Voluminous afro", note: "Rounded, soft and full",
    tryOnPrompt: "a big rounded voluminous afro in {color}, soft full coily texture, perfectly shaped",
    defaultInstall: "glueless_wig", hairKind: "synthetic", length: "shoulder", heat: false,
    careCategories: ["leave-in", "oil", "curl-cream"], tools: ["afro pick"], accessories: [] },
  { id: "mermaid-waves", vibe: "big-and-bouncy", name: "Mermaid waves", note: "Long, loose and wavy",
    tryOnPrompt: "very long loose mermaid waves in {color}, soft S-shaped waves flowing past the waist, shiny",
    defaultInstall: "sew_in", hairKind: "human", length: "hip", heat: true,
    careCategories: ["leave-in", "mousse", "heat-protectant"], tools: ["Curling Iron or Wand"], accessories: [] },
  { id: "old-hollywood-waves", vibe: "big-and-bouncy", name: "Old Hollywood waves", note: "Deep side part, sculpted waves",
    tryOnPrompt: "old Hollywood glamour waves in {color}, deep side part, sculpted brushed-out waves, shoulder length, high shine",
    defaultInstall: "glueless_wig", hairKind: "human", length: "bra_strap", heat: true,
    careCategories: ["heat-protectant", "shine-finishing", "hairspray"], tools: ["Curling Iron or Wand"], accessories: [] },
  { id: "defined-curls", vibe: "big-and-bouncy", name: "Defined curls", note: "Juicy, bouncy coils and curls",
    tryOnPrompt: "juicy defined curls in {color}, bouncy springy coils with clear curl pattern, shoulder to mid-back length",
    defaultInstall: "glueless_wig", hairKind: "human", length: "bra_strap", heat: false,
    careCategories: ["curl-cream", "gel", "leave-in"], tools: ["Diffuser Attachment"], accessories: [] },

  // Braids and twists
  { id: "waist-length-knotless", vibe: "braids-and-twists", name: "Waist-length knotless", note: "Long, light, parted clean",
    tryOnPrompt: "waist-length knotless box braids in {color}, neat square parts, smooth and lightweight, hanging down the back",
    defaultInstall: "braids_twists", hairKind: "synthetic", length: "waist", heat: false,
    careCategories: ["scalp-treatment", "oil", "mousse"], tools: ["Rat Tail Comb"], accessories: [] },
  { id: "boho-goddess-braids", vibe: "braids-and-twists", name: "Boho goddess braids", note: "Curly pieces left out",
    tryOnPrompt: "bohemian goddess braids in {color}, with loose curly pieces left out along the braids and curly ends, waist length",
    defaultInstall: "braids_twists", hairKind: "human", length: "waist", heat: false,
    careCategories: ["scalp-treatment", "oil", "curl-cream"], tools: ["Rat Tail Comb"], accessories: [] },
  { id: "fulani-braids-beads", vibe: "braids-and-twists", name: "Fulani braids with beads", note: "Cornrows up front, beads",
    tryOnPrompt: "Fulani braids in {color}, straight-back cornrows up the front with a center braid, long braids with gold beads on the ends",
    defaultInstall: "braids_twists", hairKind: "synthetic", length: "bra_strap", heat: false,
    careCategories: ["scalp-treatment", "gel", "oil"], tools: ["Rat Tail Comb"], accessories: ["braid beads"] },
  { id: "passion-twist-crown", vibe: "braids-and-twists", name: "Passion twist crown", note: "Soft, springy, piled high",
    tryOnPrompt: "soft springy passion twists in {color}, piled high on top of the head in a crown, loose curly ends",
    defaultInstall: "braids_twists", hairKind: "synthetic", length: "bra_strap", heat: false,
    careCategories: ["scalp-treatment", "oil", "mousse"], tools: ["crochet needle"], accessories: [] },
  { id: "butterfly-locs", vibe: "braids-and-twists", name: "Butterfly locs", note: "Bohemian, textured, airy",
    tryOnPrompt: "butterfly locs in {color}, bohemian distressed textured locs with loose wavy pieces, shoulder to mid-back length",
    defaultInstall: "crochet", hairKind: "synthetic", length: "bra_strap", heat: false,
    careCategories: ["scalp-treatment", "oil", "leave-in"], tools: ["crochet needle"], accessories: [] },
  { id: "stitch-braid-ponytail", vibe: "braids-and-twists", name: "Stitch braid ponytail", note: "Sharp lines, long tail",
    tryOnPrompt: "sharp stitch feed-in braids in {color}, straight-back lines gathered into a long high braided ponytail",
    defaultInstall: "braids_twists", hairKind: "synthetic", length: "waist", heat: false,
    careCategories: ["gel", "scalp-treatment", "oil"], tools: ["Rat Tail Comb", "edge brush"], accessories: ["hair ties"] },

  // Short and daring
  { id: "pixie-cut", vibe: "short-and-daring", name: "Pixie cut", note: "Cropped, bold, all face",
    tryOnPrompt: "a short cropped pixie cut in {color}, shaped close to the head, tapered sides, textured top, bold and face-forward",
    defaultInstall: "glueless_wig", hairKind: "human", length: "shoulder", heat: true,
    careCategories: ["styler", "shine-finishing", "gel"], tools: [], accessories: [] },
  { id: "finger-waves", vibe: "short-and-daring", name: "Finger waves", note: "Sculpted S waves, vintage",
    tryOnPrompt: "vintage finger waves in {color}, sculpted glossy S-shaped waves molded close to the head, short length",
    defaultInstall: "glueless_wig", hairKind: "human", length: "shoulder", heat: false,
    careCategories: ["gel", "mousse", "styler"], tools: ["edge brush"], accessories: [] },
  { id: "tapered-curly-cut", vibe: "short-and-daring", name: "Tapered curly cut", note: "Short sides, curls on top",
    tryOnPrompt: "a tapered cut in {color}, short faded sides and a top of defined short coily curls",
    defaultInstall: "glueless_wig", hairKind: "human", length: "shoulder", heat: false,
    careCategories: ["curl-cream", "gel", "leave-in"], tools: ["Diffuser Attachment"], accessories: [] },
  { id: "wolf-cut", vibe: "short-and-daring", name: "Wolf cut", note: "Choppy layers, a little wild",
    tryOnPrompt: "a shaggy wolf cut in {color}, choppy layers, volume at the crown, wispy textured ends, shoulder length",
    defaultInstall: "glueless_wig", hairKind: "heat_resistant_synthetic", length: "shoulder", heat: true,
    careCategories: ["styler", "volumizing", "heat-protectant"], tools: [], accessories: [] },
  { id: "curly-bob", vibe: "short-and-daring", name: "Curly bob", note: "Round, bouncy, jaw-length",
    tryOnPrompt: "a round bouncy curly bob in {color}, jaw-length defined curls with lots of body",
    defaultInstall: "glueless_wig", hairKind: "human", length: "shoulder", heat: false,
    careCategories: ["curl-cream", "gel", "leave-in"], tools: ["Diffuser Attachment"], accessories: [] },
  { id: "curtain-bang-shag", vibe: "short-and-daring", name: "Curtain-bang shag", note: "Feathered, face-framing layers",
    tryOnPrompt: "a feathered shag in {color}, soft curtain bangs and face-framing layers, tousled, shoulder length",
    defaultInstall: "glueless_wig", hairKind: "heat_resistant_synthetic", length: "shoulder", heat: true,
    careCategories: ["styler", "heat-protectant", "volumizing"], tools: [], accessories: [] },

  // Play and updos
  { id: "space-buns", vibe: "play-and-updos", name: "Space buns", note: "Two buns, big energy",
    tryOnPrompt: "two high space buns in {color}, one on each side of the crown, edges smooth, a few face-framing strands",
    defaultInstall: "ponytail_bun", hairKind: "synthetic", length: "shoulder", heat: false,
    careCategories: ["gel", "styler", "hairspray"], tools: ["edge brush"], accessories: ["hair ties", "hair pins"] },
  { id: "high-puff", vibe: "play-and-updos", name: "High puff", note: "Full and sky-high",
    tryOnPrompt: "a full round high puff in {color}, coily textured hair gathered at the crown, smooth laid edges",
    defaultInstall: "ponytail_bun", hairKind: "synthetic", length: "shoulder", heat: false,
    careCategories: ["gel", "leave-in", "oil"], tools: ["edge brush"], accessories: ["scrunchie"] },
  { id: "bantu-knot-crown", vibe: "play-and-updos", name: "Bantu knot crown", note: "Coiled knots, sculptural",
    tryOnPrompt: "a crown of Bantu knots in {color}, tightly coiled knots arranged around the head, neat parts between them",
    defaultInstall: "diy_at_home", hairKind: "synthetic", length: "shoulder", heat: false,
    careCategories: ["leave-in", "curl-cream", "oil"], tools: ["Rat Tail Comb"], accessories: ["hair pins"] },
  { id: "braided-crown", vibe: "play-and-updos", name: "Braided crown", note: "A braid worn like a halo",
    tryOnPrompt: "a long thick braid in {color} wrapped around the head like a halo crown, smooth and neat",
    defaultInstall: "braids_twists", hairKind: "synthetic", length: "waist", heat: false,
    careCategories: ["gel", "scalp-treatment", "oil"], tools: ["Rat Tail Comb"], accessories: ["hair pins"] },
  { id: "half-up-twist", vibe: "play-and-updos", name: "Half-up twist", note: "Twisted top, hair down",
    tryOnPrompt: "a half-up half-down style in {color}, twisted rope sections pinned up on top, the rest of the hair falling loose and long",
    defaultInstall: "clip_ins", hairKind: "human", length: "bra_strap", heat: false,
    careCategories: ["styler", "leave-in", "gel"], tools: [], accessories: ["hair pins"] },
  { id: "curly-high-pony", vibe: "play-and-updos", name: "Curly high pony", note: "Springy and playful",
    tryOnPrompt: "a high ponytail of springy defined curls in {color}, big curly tail at the crown, laid edges",
    defaultInstall: "ponytail_bun", hairKind: "synthetic", length: "bra_strap", heat: false,
    careCategories: ["curl-cream", "gel", "leave-in"], tools: ["edge brush"], accessories: ["scrunchie"] },

  // Main character
  { id: "y2k-crimps", vibe: "main-character", name: "Y2K crimps", note: "Zigzag texture, early 2000s",
    tryOnPrompt: "crimped hair in {color}, tight zigzag crimp texture from root to tip, long and voluminous, early 2000s style",
    defaultInstall: "glueless_wig", hairKind: "heat_resistant_synthetic", length: "bra_strap", heat: true,
    careCategories: ["heat-protectant", "styler", "hairspray"], tools: ["hair crimper"], accessories: [] },
  { id: "curtain-bangs-layers", vibe: "main-character", name: "Curtain bangs and layers", note: "Soft bangs, face-framing",
    tryOnPrompt: "long soft layers in {color} with curtain bangs parted in the middle, face-framing, blown out with movement",
    defaultInstall: "glueless_wig", hairKind: "human", length: "bra_strap", heat: true,
    careCategories: ["heat-protectant", "shine-finishing", "styler"], tools: ["Blow Dryer"], accessories: [] },
  { id: "rapunzel-waves", vibe: "main-character", name: "Rapunzel waves", note: "Floor-skimming, silky waves",
    tryOnPrompt: "extremely long silky waves in {color}, hair reaching the hips, soft loose waves, shiny and healthy",
    defaultInstall: "sew_in", hairKind: "human", length: "hip", heat: true,
    careCategories: ["leave-in", "detangler", "heat-protectant"], tools: ["Curling Iron or Wand"], accessories: [] },
  { id: "ringlet-curls", vibe: "main-character", name: "Ringlet curls", note: "Tight spirals, storybook",
    tryOnPrompt: "tight spiral ringlet curls in {color}, uniform corkscrew curls, shoulder to mid-back length, storybook look",
    defaultInstall: "glueless_wig", hairKind: "human", length: "bra_strap", heat: false,
    careCategories: ["curl-cream", "gel", "mousse"], tools: ["Diffuser Attachment"], accessories: [] },
  { id: "pop-star-pigtails", vibe: "main-character", name: "Pop-star pigtails", note: "Long, bold, bouncy",
    tryOnPrompt: "two long high pigtails in {color}, one on each side, bouncy and bold, with a clean center part",
    defaultInstall: "ponytail_bun", hairKind: "synthetic", length: "waist", heat: false,
    careCategories: ["gel", "styler", "hairspray"], tools: ["edge brush"], accessories: ["hair ties"] },
  { id: "silk-press-flip", vibe: "main-character", name: "Silk press and flip", note: "Bone straight with a flip",
    tryOnPrompt: "a silk press in {color}, bone straight and silky with the ends flipped under and out, shoulder length, high shine",
    defaultInstall: "glueless_wig", hairKind: "human", length: "bra_strap", heat: true,
    careCategories: ["heat-protectant", "shine-finishing", "styler"], tools: ["Flat Iron"], accessories: [] },
];

export type BoothColorCare = "toning" | "color_safe" | "none";

export type BoothColor = {
  id: string;
  label: string;
  hex: string;
  /** Words used in the try-on prompt. */
  promptPhrase: string;
  /**
   * Hair color codes sold today (lib/sampleHair.ts uses 1, 1B, 2, 4, 27, 30, 350, 613).
   * Empty means no sample hair comes in this color yet.
   */
  hairCodes: string[];
  /**
   * What color care the cart should add. Toning for light shades that turn
   * brassy, color-safe for fashion and dyed shades on human hair, none for
   * natural dark shades.
   */
  care: BoothColorCare;
};

export const BOOTH_COLORS: BoothColor[] = [
  { id: "jet-black", label: "Jet black", hex: "#0a0a0a", promptPhrase: "jet black", hairCodes: ["1", "1B"], care: "none" },
  { id: "dark-brown", label: "Dark brown", hex: "#3b2314", promptPhrase: "dark brown", hairCodes: ["2"], care: "none" },
  { id: "chestnut", label: "Chestnut", hex: "#6b4226", promptPhrase: "chestnut brown", hairCodes: ["4"], care: "none" },
  { id: "honey-blonde", label: "Honey blonde", hex: "#c99b46", promptPhrase: "honey blonde", hairCodes: ["27"], care: "toning" },
  { id: "platinum", label: "Platinum", hex: "#e6e0cf", promptPhrase: "platinum blonde", hairCodes: ["613"], care: "toning" },
  { id: "auburn", label: "Auburn", hex: "#8a3b1e", promptPhrase: "auburn", hairCodes: ["30"], care: "color_safe" },
  { id: "copper", label: "Copper", hex: "#b3612c", promptPhrase: "bright copper", hairCodes: ["350"], care: "color_safe" },
  { id: "burgundy", label: "Burgundy", hex: "#5a1026", promptPhrase: "deep burgundy", hairCodes: [], care: "color_safe" },
  { id: "ruby-red", label: "Ruby red", hex: "#b3122e", promptPhrase: "ruby red", hairCodes: [], care: "color_safe" },
  { id: "hot-pink", label: "Hot pink", hex: "#e83e8c", promptPhrase: "hot pink", hairCodes: [], care: "color_safe" },
  { id: "orange", label: "Orange", hex: "#f07b1a", promptPhrase: "bright orange", hairCodes: [], care: "color_safe" },
  { id: "silver", label: "Silver", hex: "#b9bdc8", promptPhrase: "silver gray", hairCodes: [], care: "toning" },
  { id: "electric-blue", label: "Electric blue", hex: "#1f5cff", promptPhrase: "electric blue", hairCodes: [], care: "color_safe" },
  { id: "emerald", label: "Emerald", hex: "#0b8f58", promptPhrase: "emerald green", hairCodes: [], care: "color_safe" },
  { id: "lavender", label: "Lavender", hex: "#a78bda", promptPhrase: "lavender purple", hairCodes: [], care: "color_safe" },
  { id: "pastel-pink", label: "Pastel pink", hex: "#f3b3cf", promptPhrase: "pastel pink", hairCodes: [], care: "color_safe" },
  { id: "teal", label: "Teal", hex: "#12a3a3", promptPhrase: "teal", hairCodes: [], care: "color_safe" },
  { id: "violet", label: "Violet", hex: "#6a2fb0", promptPhrase: "deep violet purple", hairCodes: [], care: "color_safe" },
];

/** Final try-on prompt for a look and a color. A null color means Keep my color. */
export function boothTryOnPrompt(look: BoothLook, color: BoothColor | null): string {
  return look.tryOnPrompt.replace("{color}", color ? color.promptPhrase : "natural color");
}
