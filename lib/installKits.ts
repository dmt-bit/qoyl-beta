import type { SupabaseClient } from "@supabase/supabase-js";
import type { CartItem } from "@/lib/styleCart";

// DIY install kits. The data lives in five tables (supabase/create_install_kits.sql):
// each install method belongs to a kit with its supplies, times, lifespan and a
// fit rating for hair types 1 to 4. This file reads that data and turns it into
// the labels, notes and cart items Style Match shows.
//
// Everything here fails soft: if the tables are missing or empty (the SQL has not
// been run), every function returns null or an empty list and Style Match behaves
// exactly as it did before.

export type InstallFitRating = "best" | "works" | "careful" | "not_advised";
export type InstallOffer = "yes" | "advanced" | "no";

export type InstallKit = {
  id: string;
  name: string;
  sort_order: number;
  care_first: string[];
  avoid_note: string | null;
  directions_url: string | null;
};

export type InstallMethod = {
  install_type: string;
  kit_id: string;
  label: string;
  offer: InstallOffer;
  first_time_min_minutes: number | null;
  first_time_max_minutes: number | null;
  practiced_min_minutes: number | null;
  practiced_max_minutes: number | null;
  lasts_min_days: number | null;
  lasts_max_days: number | null;
  lasts_note: string | null;
  upkeep: string | null;
  helper_needed: boolean;
};

export type InstallKitItem = {
  kit_id: string | null;
  name: string;
  kind: "supply" | "tool" | "guide";
  note: string | null;
  price_usd: number | null;
  catalog_product_id: string | null;
  sort_order: number;
};

export type InstallFit = {
  install_type: string;
  hair_type: number;
  rating: InstallFitRating;
  type4_caveat: boolean;
  why: string | null;
};

export type InstallKitData = {
  kits: InstallKit[];
  methods: InstallMethod[];
  items: InstallKitItem[];
  fit: InstallFit[];
  notes: { key: string; note: string; sort_order: number }[];
};

// ---- Loading ---------------------------------------------------------------

let cache: { at: number; data: InstallKitData | null } | null = null;
const CACHE_MS = 5 * 60 * 1000;

/** Reads all five tables. Returns null when they are missing or empty. Cached for 5 minutes per server or tab. */
export async function fetchInstallKitData(client: SupabaseClient): Promise<InstallKitData | null> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.data;
  try {
    const [kits, methods, items, fit, notes] = await Promise.all([
      client.from("install_kits").select("*").eq("active", true).order("sort_order"),
      client.from("install_methods").select("*"),
      client.from("install_kit_items").select("*").eq("active", true).order("sort_order"),
      client.from("install_hair_fit").select("*"),
      client.from("install_fit_notes").select("*").order("sort_order"),
    ]);
    if (kits.error || methods.error || items.error || fit.error || notes.error) {
      cache = { at: Date.now(), data: null };
      return null;
    }
    const data: InstallKitData = {
      kits: (kits.data ?? []) as InstallKit[],
      methods: (methods.data ?? []) as InstallMethod[],
      items: ((items.data ?? []) as InstallKitItem[]).map((i) => ({
        ...i,
        price_usd: i.price_usd == null ? null : Number(i.price_usd),
      })),
      fit: (fit.data ?? []) as InstallFit[],
      notes: (notes.data ?? []) as InstallKitData["notes"],
    };
    const result = data.methods.length === 0 ? null : data;
    cache = { at: Date.now(), data: result };
    return result;
  } catch {
    cache = { at: Date.now(), data: null };
    return null;
  }
}

/** For tests and after an admin edit. */
export function clearInstallKitCache() {
  cache = null;
}

// ---- Pure helpers ------------------------------------------------------------

/** 1 to 4 from a curl type such as "4c" or "3b". Null for "not_sure" or empty. */
export function hairTypeNumber(curlType: string | null | undefined): 1 | 2 | 3 | 4 | null {
  const c = (curlType ?? "").trim().charAt(0);
  return c === "1" || c === "2" || c === "3" || c === "4" ? (Number(c) as 1 | 2 | 3 | 4) : null;
}

export const FIT_LABELS: Record<InstallFitRating, string> = {
  best: "Great fit for your hair",
  works: "Works with your hair",
  careful: "Be careful with your hair type",
  not_advised: "Not advised for your hair type",
};

export const FIT_SHORT_LABELS: Record<InstallFitRating, string> = {
  best: "Great fit",
  works: "Works",
  careful: "Be careful",
  not_advised: "Not advised",
};

export function findMethod(data: InstallKitData, installType: string | null | undefined): InstallMethod | null {
  if (!installType) return null;
  return data.methods.find((m) => m.install_type === installType) ?? null;
}

export function fitFor(
  data: InstallKitData,
  installType: string | null | undefined,
  curlType: string | null | undefined
): InstallFit | null {
  const type = hairTypeNumber(curlType);
  if (!installType || !type) return null;
  return data.fit.find((f) => f.install_type === installType && f.hair_type === type) ?? null;
}

export function formatMinutes(min: number | null, max: number | null): string | null {
  if (min == null && max == null) return null;
  const lo = min ?? max!;
  const hi = max ?? min!;
  const part = (m: number) => (m >= 90 ? `${Math.round((m / 60) * 2) / 2}` : `${m}`);
  const unitOf = (m: number) => (m >= 90 ? "hours" : "min");
  if (lo === hi) return `${part(lo)} ${unitOf(lo)}`;
  // Same unit: "20 to 40 min" or "5 to 8 hours". Mixed: "45 min to 2 hours".
  if (unitOf(lo) === unitOf(hi)) return `${part(lo)} to ${part(hi)} ${unitOf(hi)}`;
  return `${part(lo)} ${unitOf(lo)} to ${part(hi)} ${unitOf(hi)}`;
}

/** "First time: 20 to 40 min (practiced: 5 to 15 min). Lasts: Daily on and off." */
export function methodTimeLine(method: InstallMethod): string | null {
  if (method.offer === "no") return null;
  const first = formatMinutes(method.first_time_min_minutes, method.first_time_max_minutes);
  const practiced = formatMinutes(method.practiced_min_minutes, method.practiced_max_minutes);
  const parts: string[] = [];
  if (first) parts.push(`First time: ${first}${practiced ? ` (practiced: ${practiced})` : ""}`);
  if (method.lasts_note) parts.push(`Lasts: ${method.lasts_note}`);
  return parts.length > 0 ? parts.join(". ") + "." : null;
}

export function type4Notes(data: InstallKitData): string[] {
  return data.notes.filter((n) => n.key.startsWith("type4_")).map((n) => n.note);
}

/** One plain sentence for a Careful or Not advised pick. Null when there is nothing to warn about. */
export function fitWarning(fit: InstallFit | null, method: InstallMethod | null): string | null {
  if (!fit || (fit.rating !== "careful" && fit.rating !== "not_advised")) return null;
  const name = method?.label ?? "This method";
  const head = fit.rating === "not_advised" ? `${name} is not advised for your hair type.` : `${name} needs extra care on your hair type.`;
  return fit.why ? `${head} ${fit.why}` : head;
}

/** What the cart shows on the hair item: the warning, and the type 4 caveats when they apply. */
export function installNoteFor(
  data: InstallKitData,
  installType: string | null | undefined,
  curlType: string | null | undefined
): string | null {
  const method = findMethod(data, installType);
  if (!method) return null;
  const fit = fitFor(data, installType, curlType);
  const parts: string[] = [];
  const warning = fitWarning(fit, method);
  if (warning) parts.push(warning);
  if (fit?.type4_caveat) parts.push(...type4Notes(data));
  if (method.helper_needed) parts.push("A helper makes the back of the head much easier.");
  return parts.length > 0 ? parts.join(" ") : null;
}

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

/** True when two item names are the same thing ("Wig stand" and "Wig Stand or Mannequin Head"). */
export function sameItemName(a: string, b: string): boolean {
  const x = normalizeName(a);
  const y = normalizeName(b);
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x);
}

/** Kit supplies for a method as cart items: the base items plus the kit's own. Empty when the method is not offered. */
/** One flat fee covers every supply and tool in a kit. Change it here. */
export const INSTALL_KIT_FEE_USD = 15;

export function kitCartItems(data: InstallKitData, installType: string | null | undefined): CartItem[] {
  const method = findMethod(data, installType);
  if (!method || method.offer === "no") return [];
  const kit = data.kits.find((k) => k.id === method.kit_id);
  const rows = data.items
    .filter((i) => i.kit_id == null || i.kit_id === method.kit_id)
    .sort((a, b) => (a.kit_id == null ? 0 : 1) - (b.kit_id == null ? 0 : 1) || a.sort_order - b.sort_order);
  const fee: CartItem = {
    product_id: null,
    product_name: "Accessories and tools fee",
    product_type: "tool",
    seller_type: "qoyl_seller",
    seller_url: "/store/checkout",
    affiliate_url: null,
    price_estimate: INSTALL_KIT_FEE_USD,
    compat_score: null,
    quantity: 1,
    status: "pending",
    kit_item: true,
    kit_name: kit?.name ?? null,
    kit_kind: "fee",
    kit_note: "Covers every supply, tool and the directions card listed below.",
  };
  const included = rows.map((row) => ({
    product_id: null,
    product_name: row.name,
    product_type: "tool" as const,
    seller_type: "qoyl_seller" as const,
    seller_url: "/store/checkout",
    affiliate_url: null,
    // Priced by the flat fee above, so the items themselves carry no price.
    price_estimate: null,
    compat_score: null,
    quantity: 1,
    status: "pending" as const,
    kit_item: true,
    kit_name: kit?.name ?? null,
    kit_kind: row.kind,
    kit_note: row.note,
  }));
  return [fee, ...included];
}

/**
 * Adds the kit to a finished list of cart items and notes on the hair item.
 * Existing tools the kit already includes are dropped so nothing shows twice.
 * Returns the items unchanged when there is no data or the method is unknown.
 */
export function applyInstallKit(
  items: CartItem[],
  data: InstallKitData | null,
  installType: string | null | undefined,
  curlType: string | null | undefined
): CartItem[] {
  if (!data || !installType) return items;
  const kit = kitCartItems(data, installType);
  const note = installNoteFor(data, installType, curlType);
  if (kit.length === 0 && !note) return items;

  const kitNames = kit.map((k) => k.product_name);
  const kept = items.filter(
    (i) => !(i.product_type === "tool" && !i.kit_item && kitNames.some((n) => sameItemName(i.product_name, n)))
  );
  const withNote = kept.map((i) => (i.product_type === "fake_hair" && note ? { ...i, install_note: note } : i));

  // Kit sits right after the products and before the tutorial.
  const tutorialIndex = withNote.findIndex((i) => i.product_type === "tutorial");
  if (tutorialIndex === -1) return [...withNote, ...kit];
  return [...withNote.slice(0, tutorialIndex), ...kit, ...withNote.slice(tutorialIndex)];
}
