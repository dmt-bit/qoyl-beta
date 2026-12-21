// Per-shot try-on: puts the chosen hairstyle on one booth photo, a few
// seconds after it's taken. Server-only.
//
// Providers (BOOTH_TRYON):
//   reference  (default) no change; the look shows as a card on the strip
//   simulated  dev/rehearsal: returns the photo unchanged after a short wait
//   fal        fal-ai/image-editing/hair-change (the model Style Match uses)
//
// Privacy rules for the fal provider (brief §7.8, BIPA):
//   - the photo goes to fal inside the request (data URI), never through
//     fal's public file storage, and sync_mode asks fal to return the
//     result inline instead of keeping a hosted copy;
//   - if fal still answers with a hosted URL, we copy the image into our
//     private bucket straight away;
//   - nothing is sent to fal unless BOOTH_TRYON=fal is set. Keep it off
//     in production until the BIPA review and Daily sign off.

export interface StylizeResult {
  dataUrl: string;
  styled: boolean;
  provider: string;
  ms: number;
}

export interface FrameTryOnProvider {
  name: string;
  stylize(dataUrl: string, prompt: string): Promise<StylizeResult>;
}

const FAL_ENDPOINT = "https://fal.run/fal-ai/image-editing/hair-change";
/** fal's listed price, for cost telemetry only. [PLACEHOLDER] confirm on the invoice. */
export const FAL_COST_PER_IMAGE_USD = 0.04;

class ReferenceProvider implements FrameTryOnProvider {
  name = "reference";
  async stylize(dataUrl: string): Promise<StylizeResult> {
    return { dataUrl, styled: false, provider: this.name, ms: 0 };
  }
}

class SimulatedProvider implements FrameTryOnProvider {
  name = "simulated";
  async stylize(dataUrl: string): Promise<StylizeResult> {
    const t = Date.now();
    await new Promise((r) => setTimeout(r, Number(process.env.BOOTH_TRYON_SIM_MS) || 2500));
    if (process.env.BOOTH_TRYON_SIM_FAIL === "true") throw new Error("simulated failure");
    return { dataUrl, styled: true, provider: this.name, ms: Date.now() - t };
  }
}

class FalHairChangeProvider implements FrameTryOnProvider {
  name = "fal-hair-change";
  async stylize(dataUrl: string, prompt: string): Promise<StylizeResult> {
    const key = process.env.FAL_KEY;
    if (!key) throw new Error("FAL_KEY is not set");
    const t = Date.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), (Number(process.env.BOOTH_TRYON_TIMEOUT_S) || 30) * 1000);
    try {
      const res = await fetch(FAL_ENDPOINT, {
        method: "POST",
        signal: ctrl.signal,
        headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          image_url: dataUrl,
          prompt,
          num_inference_steps: 30,
          guidance_scale: 3.5,
          output_format: "jpeg",
          sync_mode: true,
        }),
      });
      if (!res.ok) throw new Error(`fal ${res.status}`);
      const out = (await res.json()) as { images?: { url?: string }[] };
      const url = out.images?.[0]?.url;
      if (!url) throw new Error("fal returned no image");
      const styledDataUrl = url.startsWith("data:") ? url : await toDataUrl(url);
      return { dataUrl: styledDataUrl, styled: true, provider: this.name, ms: Date.now() - t };
    } finally {
      clearTimeout(timer);
    }
  }
}

async function toDataUrl(url: string): Promise<string> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`fetch styled image ${r.status}`);
  const type = r.headers.get("content-type")?.split(";")[0] || "image/jpeg";
  return `data:${type};base64,${Buffer.from(await r.arrayBuffer()).toString("base64")}`;
}

export function getFrameTryOnProvider(): FrameTryOnProvider {
  switch (process.env.BOOTH_TRYON) {
    case "fal":
      return new FalHairChangeProvider();
    case "simulated":
      return new SimulatedProvider();
    default:
      return new ReferenceProvider();
  }
}

/**
 * Prompt for the chosen look. Uses the style's own description when the
 * styles table has one. [PLACEHOLDER] hand-tuned prompts per style,
 * tested across straight to coily hair and all ages before launch.
 */
export function hairPrompt(style: { name: string; description?: string | null }): string {
  const look = style.description?.trim() ? `${style.name}: ${style.description.trim()}` : style.name;
  return `${look} hairstyle. Same person, same face, same skin tone, same expression, same lighting and background. Realistic hair.`;
}
