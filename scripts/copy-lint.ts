// Copy lint (brief §7 and §8): fails if guest-facing text contains banned
// words, or if a cart surface is missing the disclosure.
//
//   npm run copy:lint
//
// Scope: every booth content file, the booth UI and email, and the Style
// Match UI. Code comments are ignored; string literals and JSX text count.
// Marketing pages (/ai, /for-brands, /for-stylists) are outside this scope
// for now and are listed in docs/booth/NOTES.md.

import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";

const ROOT = process.cwd();

const BANNED: { re: RegExp; why: string }[] = [
  { re: /\bAI\b/, why: 'say "matching system", not "AI"' },
  { re: /\bA\.I\./i, why: 'say "matching system", not "AI"' },
  { re: /\bML\b/, why: 'say "matching system", not "ML"' },
  { re: /\balgorithm(s|ic)?\b/i, why: 'say "matching system", not "algorithm"' },
  { re: /\bcures?\b|\bcured\b/i, why: "no medical claims" },
  { re: /\btreats\b|\btreating\b/i, why: "no medical claims" },
  { re: /\binflammation\b|\binflammatory\b/i, why: "no medical claims" },
  { re: /hair[\s-]loss fix/i, why: "no medical claims" },
];

const TARGETS = [
  "content/booth",
  "app/booth",
  "app/api/booth",
  "lib/booth/email.ts",
  "lib/booth/client.ts",
  "app/style-match",
  "components/TryOnModal.tsx",
  "components/VisualBrowseStrip.tsx",
  "components/StyleMatchCTAStrip.tsx",
];

/** Files that show a cart or shop link and must carry the disclosure. */
const CART_SURFACES = ["app/booth/r/[token]/page.tsx", "lib/booth/email.ts"];

function walk(p: string): string[] {
  const full = join(ROOT, p);
  let st;
  try {
    st = statSync(full);
  } catch {
    return [];
  }
  if (st.isFile()) return [p];
  return readdirSync(full).flatMap((n) => walk(join(p, n)));
}

function stripComments(src: string): string {
  // Keep line numbers stable: replace comment text with spaces.
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`])\/\/[^\n]*/g, (m, pre) => pre + " ".repeat(m.length - pre.length))
    .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, (m) => m.replace(/[^\n]/g, " "));
}

function jsonStrings(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => jsonStrings(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => jsonStrings(x, out));
  return out;
}

const problems: string[] = [];

for (const file of TARGETS.flatMap(walk)) {
  if (!/\.(tsx?|json)$/.test(file) || file.endsWith(".test.ts")) continue;
  const raw = readFileSync(join(ROOT, file), "utf8");
  if (file.endsWith(".json")) {
    for (const s of jsonStrings(JSON.parse(raw)))
      for (const b of BANNED) if (b.re.test(s)) problems.push(`${file}: "${s.slice(0, 80)}" (${b.why})`);
    continue;
  }
  const lines = stripComments(raw).split("\n");
  lines.forEach((line, i) => {
    // Skip import lines and obvious identifiers-only lines.
    if (/^\s*import\s/.test(line)) return;
    for (const b of BANNED)
      if (b.re.test(line)) problems.push(`${file}:${i + 1}: ${line.trim().slice(0, 100)} (${b.why})`);
  });
}

for (const file of CART_SURFACES) {
  const src = readFileSync(join(ROOT, file), "utf8");
  if (!src.includes("disclosure.cart")) problems.push(`${file}: cart surface without the cart disclosure`);
}

if (problems.length) {
  console.error(`copy:lint found ${problems.length} problem(s):\n` + problems.map((p) => `  - ${p}`).join("\n"));
  process.exit(1);
}
console.log("copy:lint passed");
