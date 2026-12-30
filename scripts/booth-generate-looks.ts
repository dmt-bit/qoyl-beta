// Makes the photobooth's look photos: every look in its natural color, then
// every look in each of the 18 colors, and saves them to a public storage
// bucket. Run it once, and again only when you add a look or color. It skips
// pictures that already exist, so a stopped run can simply be started again.
//
// Needs these in your own shell (never in chat):
//   FAL_KEY, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
//
//   npm run booth:looks -- --estimate        count pictures and cost, change nothing
//   npm run booth:looks -- --only=glass-hair try one look first (recommended)
//   npm run booth:looks                      make everything that is missing
//   npm run booth:looks -- --base-only       only the 36 natural-color photos
//
// After regenerating, raise LOOK_PHOTO_VERSION in lib/booth/lookPhotos.ts.

import { BOOTH_COLORS, BOOTH_LOOKS, boothTryOnPrompt } from "../lib/boothLooks";
import { LOOK_PHOTO_BUCKET, lookPhotoPath } from "../lib/booth/lookPhotos";
import { runHairChange } from "../lib/falTryOn";

// The people in the photos. Looks rotate through this list so the menu shows a
// range of faces. Edit freely; the same look always gets the same person.
const MODELS = [
  "a young Black woman with deep brown skin",
  "a young Black woman with medium brown skin",
  "a young Black woman with light brown skin",
  "a young Latina woman",
  "a young woman with olive skin",
  "a young Black woman with dark skin",
];

// Rough price per picture in dollars, only for the estimate. Check fal's pricing page.
const PRICE_PER_IMAGE = 0.04;

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const value = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];

const only = value("only");
const concurrency = Number(value("concurrency") ?? 3);
const looks = only ? BOOTH_LOOKS.filter((l) => l.id === only) : BOOTH_LOOKS;
const colors = flag("base-only") ? [] : BOOTH_COLORS;

function portraitPrompt(lookIndex: number, hair: string) {
  const model = MODELS[lookIndex % MODELS.length];
  return (
    `Studio portrait photo of ${model}, head and shoulders, looking straight at the camera with a soft smile, ` +
    `wearing ${hair}. Plain light gray background, soft studio lighting, sharp focus, photorealistic, ` +
    `the whole hairstyle visible from the top of the head down to its full length.`
  );
}

async function main() {
  if (looks.length === 0) {
    console.error(`No look called "${only}". Look ids are in lib/boothLooks.ts.`);
    process.exit(1);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const falKey = process.env.FAL_KEY;
  const needed = flag("estimate") ? [] : [["FAL_KEY", falKey], ["NEXT_PUBLIC_SUPABASE_URL", supabaseUrl], ["SUPABASE_SERVICE_ROLE_KEY", serviceKey]];
  const missing = needed.filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) {
    console.error(`Set ${missing.join(", ")} in your shell first, then run this again.`);
    process.exit(1);
  }

  const { createClient } = await import("@supabase/supabase-js");
  const admin = flag("estimate") ? null : createClient(supabaseUrl!, serviceKey!);

  // What is already saved, so a second run only fills the gaps.
  const have = new Set<string>();
  if (admin) {
    const made = await admin.storage.createBucket(LOOK_PHOTO_BUCKET, { public: true });
    if (made.error && !/already exists/i.test(made.error.message)) {
      console.error("Could not create the storage bucket:", made.error.message);
      process.exit(1);
    }
    await admin.storage.updateBucket(LOOK_PHOTO_BUCKET, { public: true });
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await admin.storage.from(LOOK_PHOTO_BUCKET).list("looks", { limit: 1000, offset });
      if (error) {
        console.error("Could not list the bucket:", error.message);
        process.exit(1);
      }
      for (const f of data ?? []) have.add(`looks/${f.name}`);
      if (!data || data.length < 1000) break;
    }
  }

  type Job = { path: string; run: () => Promise<void>; label: string; base: boolean };
  const jobs: Job[] = [];
  const baseBytes = new Map<string, Buffer>();

  async function loadBase(lookId: string): Promise<Buffer> {
    const cached = baseBytes.get(lookId);
    if (cached) return cached;
    const { data, error } = await admin!.storage.from(LOOK_PHOTO_BUCKET).download(lookPhotoPath(lookId, null));
    if (error || !data) throw new Error(`natural-color photo for ${lookId} is missing`);
    const bytes = Buffer.from(await data.arrayBuffer());
    baseBytes.set(lookId, bytes);
    return bytes;
  }

  async function save(path: string, bytes: Buffer, contentType: string) {
    const { error } = await admin!.storage.from(LOOK_PHOTO_BUCKET).upload(path, bytes, { contentType, upsert: true });
    if (error) throw new Error(`upload failed: ${error.message}`);
    have.add(path);
  }

  async function makePortrait(lookIndex: number, lookId: string) {
    const look = BOOTH_LOOKS.find((l) => l.id === lookId)!;
    const hair = boothTryOnPrompt(look, null);
    const res = await fetch("https://fal.run/fal-ai/flux/dev", {
      method: "POST",
      headers: { Authorization: `Key ${falKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: portraitPrompt(lookIndex, hair),
        image_size: { width: 768, height: 1024 },
        num_inference_steps: 28,
        guidance_scale: 3.5,
        num_images: 1,
        output_format: "jpeg",
        enable_safety_checker: true,
      }),
    });
    if (!res.ok) throw new Error(`fal image ${res.status}: ${(await res.text()).slice(0, 160)}`);
    const url: string | undefined = (await res.json())?.images?.[0]?.url;
    if (!url) throw new Error("fal returned no image");
    const img = await fetch(url);
    if (!img.ok) throw new Error(`could not download the image (${img.status})`);
    const bytes = Buffer.from(await img.arrayBuffer());
    baseBytes.set(lookId, bytes);
    await save(lookPhotoPath(lookId, null), bytes, "image/jpeg");
  }

  for (const look of looks) {
    const lookIndex = BOOTH_LOOKS.findIndex((l) => l.id === look.id);
    const basePath = lookPhotoPath(look.id, null);
    if (!have.has(basePath)) {
      jobs.push({ path: basePath, base: true, label: `${look.name} (natural color)`, run: () => makePortrait(lookIndex, look.id) });
    }
    for (const color of colors) {
      const path = lookPhotoPath(look.id, color.id);
      if (have.has(path)) continue;
      jobs.push({
        path,
        base: false,
        label: `${look.name} in ${color.label}`,
        run: async () => {
          const result = await runHairChange({
            bytes: await loadBase(look.id),
            contentType: "image/jpeg",
            prompt: boothTryOnPrompt(look, color),
          });
          if (!result.ok) throw new Error(`hair change ${result.status}: ${result.reason}`);
          await save(path, result.bytes, result.contentType);
        },
      });
    }
  }

  const total = looks.length * (1 + colors.length);
  console.log(`${total} pictures in all, ${jobs.length} still to make. About $${(jobs.length * PRICE_PER_IMAGE).toFixed(2)} at $${PRICE_PER_IMAGE} each (a rough guess).`);
  if (flag("estimate") || jobs.length === 0) return;

  // A look's natural photo has to exist before its colors, so run those first.
  const baseJobs = jobs.filter((j) => j.base);
  const colorJobs = jobs.filter((j) => !j.base);

  let done = 0;
  const failures: string[] = [];
  async function pool(list: Job[]) {
    let next = 0;
    async function worker() {
      while (next < list.length) {
        const job = list[next++];
        let lastError = "";
        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            await job.run();
            lastError = "";
            break;
          } catch (err) {
            lastError = err instanceof Error ? err.message : String(err);
            await new Promise((r) => setTimeout(r, 1500 * attempt));
          }
        }
        done++;
        if (lastError) {
          failures.push(`${job.label}: ${lastError}`);
          console.log(`[${done}/${jobs.length}] FAILED ${job.label}`);
        } else {
          console.log(`[${done}/${jobs.length}] ${job.label}`);
        }
      }
    }
    await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  }
  await pool(baseJobs);
  await pool(colorJobs);

  console.log(failures.length === 0 ? "\nDone. Every picture is saved." : `\nDone, but ${failures.length} failed. Run the same command again to fill them in:`);
  failures.slice(0, 20).forEach((f) => console.log(" -", f));
  process.exit(failures.length === 0 ? 0 : 1);
}

main();
