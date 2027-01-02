import type { ConsentInput, Intake } from "./types";

// Deliberately simple: one @, a dot in the domain, no spaces. The confirm
// step on the kiosk catches typos that pass this.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  const e = normalizeEmail(raw);
  return e.length <= 254 && EMAIL_RE.test(e);
}

export interface ConsentRules {
  photoToStyleMatchEnabled: boolean;
  hostSharingEnabled: boolean;
  /** Street mode: adults only, and a typed-name signature is required. */
  adultsOnlyWithSignature?: boolean;
}

/**
 * Applies the consent rules from brief §3.3 and §7.3. Returns the consent
 * that may be stored, or an error. Options the guest could not see are
 * forced false, whatever the request says.
 */
export function sanitizeConsent(
  input: ConsentInput,
  rules: ConsentRules
): { ok: true; consent: ConsentInput } | { ok: false; error: string } {
  if (!input.a1) return { ok: false, error: "consent_a1_required" };

  const consent: ConsentInput = {
    a1: true,
    a2: rules.photoToStyleMatchEnabled ? !!input.a2 : false,
    // No social posting of minors by default.
    b: input.isMinor ? false : !!input.b,
    c: rules.hostSharingEnabled ? !!input.c : false,
    isMinor: !!input.isMinor,
  };

  if (rules.adultsOnlyWithSignature) {
    if (input.isMinor) return { ok: false, error: "adults_only" };
    const sig = (input.signatureName ?? "").trim().replace(/\s+/g, " ");
    if (sig.length < 3 || !sig.includes(" ")) return { ok: false, error: "signature_required" };
    consent.signatureName = sig.slice(0, 120);
  }

  if (consent.isMinor) {
    const name = (input.guardianName ?? "").trim();
    const rel = (input.guardianRelationship ?? "").trim();
    if (name.length < 2 || rel.length < 2 || !input.guardianConfirmed) {
      return { ok: false, error: "guardian_required" };
    }
    consent.guardianName = name.slice(0, 120);
    consent.guardianRelationship = rel.slice(0, 60);
    consent.guardianConfirmed = true;
  }

  return { ok: true, consent };
}

const CURL = new Set([
  "1a", "1b", "1c", "2a", "2b", "2c", "3a", "3b", "3c", "4a", "4b", "4c", "not_sure",
]);
const POROSITY = new Set(["low", "medium", "high", "not sure"]);
const GOALS = new Set(["definition", "length", "volume", "protective", "sleek", "something_new"]);

export function isValidIntake(i: unknown): i is Intake {
  if (!i || typeof i !== "object") return false;
  const x = i as Record<string, unknown>;
  return (
    CURL.has(String(x.curlType)) &&
    POROSITY.has(String(x.porosity)) &&
    GOALS.has(String(x.goal))
  );
}

/** Hair types a style card should show for, given the guest's curl type. */
export function styleMatchesHairType(styleHairTypes: string[], curl: string): boolean {
  if (!styleHairTypes || styleHairTypes.length === 0) return true;
  if (curl === "not_sure") return true;
  const lower = styleHairTypes.map((h) => h.toLowerCase());
  return lower.includes(curl) || lower.includes(curl[0]) || lower.includes("all");
}
