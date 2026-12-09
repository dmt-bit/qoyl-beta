// Single place that turns a zip code into the two location-derived
// profile fields (climate and water hardness). Pure and offline, so it can
// run in the browser, in API routes, and inside the scoring engine.
//
// Why this exists: climate and water hardness used to be computed once, in
// the profile form, and stored. Any later change (a new zip typed
// somewhere else, an edit made directly in the database, or an improvement
// to the climate map) left the stored values stale until the user
// re-submitted a form that is locked for 30 days. Scoring and the
// profile loader now derive from the zip every time instead.

import { classifyClimateFromZip } from "@/lib/climateData";
import { waterHardnessFromZip } from "@/lib/waterHardnessData";
import type { ClimateZone, WaterHardness } from "@/lib/locationFactors";

export type LocationFactors = {
  climate: ClimateZone;
  waterHardness: WaterHardness;
};

const PLAUSIBLE_ZIP = /^\d{5}(-\d{4})?$/;

export function isPlausibleZip(zip: string | null | undefined): zip is string {
  return typeof zip === "string" && PLAUSIBLE_ZIP.test(zip.trim());
}

// null when the zip is missing or not a plausible US zip, so callers fall
// back to whatever is already stored rather than overwriting it with a guess.
export function deriveLocationFactors(
  zip: string | null | undefined
): LocationFactors | null {
  if (!isPlausibleZip(zip)) return null;
  const climate = classifyClimateFromZip(zip);
  if (!climate) return null;
  return { climate, waterHardness: waterHardnessFromZip(zip) };
}
