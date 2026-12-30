// Compares try-on settings on one photo, so you can pick the one that changes
// the hair but leaves your face alone. Makes 6 pictures (about $0.24) and a page
// to view them side by side.
//
// Needs FAL_KEY in your own shell (never in chat). Then:
//   npm run booth:tryon-test -- ~/Desktop/me.jpg
//   npm run booth:tryon-test -- ~/Desktop/me.jpg --look=razor-sharp-bob --color=ruby-red
//
// Open booth-tryon-test/index.html when it finishes and tell me which one wins.

import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { BOOTH_COLORS, BOOTH_LOOKS, boothTryOnPrompt } from "../lib/boothLooks";
import { runHairChange } from "../lib/falTryOn";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const value = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];

const FACE_HINT = "natural skin, face, makeup and expression unchanged";

async function main() {
  if (!file) {
    console.error("Give the path to a photo of a face, for example: npm run booth:tryon-test -- ~/Desktop/me.jpg");
    process.exit(1);
  }
  if (!process.env.FAL_KEY) {
    console.error("Set FAL_KEY in your shell first, then run this again.");
    process.exit(1);
  }
  const look = BOOTH_LOOKS.find((l) => l.id === (value("look") ?? "razor-sharp-bob"));
  const color = BOOTH_COLORS.find((c) => c.id === (value("color") ?? "ruby-red")) ?? null;
  if (!look) {
    console.error("Unknown look id. Look ids are in lib/boothLooks.ts.");
    process.exit(1);
  }
  const bytes = readFileSync(file.replace(/^~/, process.env.HOME ?? "~"));
  const contentType = /\.png$/i.test(file) ? "image/png" : "image/jpeg";
  const base = boothTryOnPrompt(look, color);

  const variants = [
    { id: "v1", label: "Today's settings", prompt: base, guidance_scale: 3.5, num_inference_steps: 30 },
    { id: "v2", label: "Face kept hint", prompt: `${base}, ${FACE_HINT}`, guidance_scale: 3.5, num_inference_steps: 30 },
    { id: "v3", label: "Face kept hint, softer edit", prompt: `${base}, ${FACE_HINT}`, guidance_scale: 2.5, num_inference_steps: 30 },
    { id: "v4", label: "Face kept hint, softest edit", prompt: `${base}, ${FACE_HINT}`, guidance_scale: 1.8, num_inference_steps: 30 },
    { id: "v5", label: "Softer edit, more steps", prompt: `${base}, ${FACE_HINT}`, guidance_scale: 2.5, num_inference_steps: 45 },
    { id: "v6", label: "Hair only wording", prompt: `only the hairstyle changes: ${base}, ${FACE_HINT}`, guidance_scale: 2.5, num_inference_steps: 30 },
  ];

  mkdirSync("booth-tryon-test", { recursive: true });
  writeFileSync("booth-tryon-test/original.jpg", bytes);
  console.log(`${look.name} in ${color?.label ?? "your own color"}. Making ${variants.length} pictures...`);

  const done = await Promise.all(
    variants.map(async (v) => {
      const r = await runHairChange({ bytes, contentType, prompt: v.prompt, guidance_scale: v.guidance_scale, num_inference_steps: v.num_inference_steps });
      if (!r.ok) {
        console.log(`  ${v.id} failed: ${r.status} ${r.reason}`);
        return { ...v, ok: false };
      }
      writeFileSync(`booth-tryon-test/${v.id}.jpg`, r.bytes);
      console.log(`  ${v.id} done (${v.label})`);
      return { ...v, ok: true };
    })
  );

  const cell = (src: string, label: string, note = "") =>
    `<figure><img src="${src}" alt=""><figcaption><b>${label}</b><br>${note}</figcaption></figure>`;
  const html = `<!doctype html><meta charset="utf-8"><title>Try-on settings</title>
<style>body{font-family:system-ui,sans-serif;margin:24px}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px}
figure{margin:0}img{width:100%;display:block}figcaption{font-size:14px;padding-top:6px}</style>
<h1>${look.name} in ${color?.label ?? "your own color"}</h1>
<main>${cell("original.jpg", "Original")}${done
    .filter((v) => v.ok)
    .map((v) => cell(`${v.id}.jpg`, `${v.id}: ${v.label}`, `edit strength ${v.guidance_scale}, ${v.num_inference_steps} steps`))
    .join("")}</main>`;
  writeFileSync("booth-tryon-test/index.html", html);
  console.log("\nOpen booth-tryon-test/index.html and tell me which picture keeps your face closest to the original with the hair you want.");
}

main();
