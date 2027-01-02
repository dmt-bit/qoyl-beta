"use client";

// Kiosk-side helpers: API calls, strip composition, printing, wipe.

import QRCode from "qrcode";
import copy from "@/content/booth/copy.v0-DRAFT.json";
import type { BoothPublicConfig } from "./config";

export { copy };

export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));
}

export function price(cents: number): string {
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

/** Shows enough of the email for the guest to recognise it, not for a passer-by to read it. */
export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return email;
  return `${user.slice(0, 2)}${"•".repeat(Math.max(1, user.length - 2))}@${domain}`;
}

function newKey(): string {
  return crypto.randomUUID();
}

export class BoothApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

/** POST with an Idempotency-Key. Reuse `key` to retry the same action safely. */
export async function boothPost<T = Record<string, unknown>>(
  path: string,
  body: unknown,
  key: string = newKey()
): Promise<T> {
  const res = await fetch(`/api/booth/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": key },
    body: JSON.stringify(body),
    cache: "no-store",
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new BoothApiError(res.status, (data as { error?: string }).error ?? "request_failed");
  return data as T;
}

// ── Strip composition ────────────────────────────────────────────────────────

export interface StripInput {
  frames: string[]; // data URLs
  styleName: string;
  styleImageUrl: string | null;
  viewUrl: string;
  config: BoothPublicConfig;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/**
 * Canvas can't read CSS variables, so resolve the self-hosted font families
 * (set by next/font on <body>) to their real names before drawing text.
 */
function fontFamilies() {
  const cs = getComputedStyle(document.body);
  const v = (name: string, fallback: string) => {
    const f = cs.getPropertyValue(name).trim();
    return f ? `${f}, ${fallback}` : fallback;
  };
  return {
    display: v("--font-fredoka", "sans-serif"),
    sans: v("--font-space-grotesk", "sans-serif"),
    mono: v("--font-space-mono", "monospace"),
  };
}

function coverDraw(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / s;
  const sh = h / s;
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

/**
 * Draws the print-ready strip at the configured size and DPI. Frame
 * templates: "signature" (logo + qoyl.live) and "event" (adds the event
 * line). [PLACEHOLDER] final frame designs from Daily.
 */
export async function composeStrip(input: StripInput): Promise<string> {
  const { widthIn, heightIn, dpi } = input.config.strip;
  const W = Math.round(widthIn * dpi);
  const H = Math.round(heightIn * dpi);
  const u = W / 600; // layout unit: designed at 600px wide
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const F = fontFamilies();
  await document.fonts?.ready;

  ctx.fillStyle = "#0a0a0a";
  ctx.fillRect(0, 0, W, H);

  // Header wordmark
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${56 * u}px ${F.display}`;
  ctx.fillText("qoyl", W / 2, 60 * u);

  const pad = 30 * u;
  const footerH = 300 * u;
  const headerH = 115 * u;
  const n = input.frames.length;
  const gap = 18 * u;
  const frameW = W - pad * 2;
  const frameH = (H - headerH - footerH - gap * (n - 1)) / n;

  for (let i = 0; i < n; i++) {
    const img = await loadImage(input.frames[i]);
    coverDraw(ctx, img, pad, headerH + i * (frameH + gap), frameW, frameH);
  }

  // Footer: look reference card (Phase 1 stand-in for try-on) + QR
  const fy = H - footerH + 20 * u;
  const qrSize = 170 * u;
  const cardW = frameW - qrSize - 20 * u;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(pad, fy, cardW, qrSize);
  if (input.styleImageUrl) {
    try {
      const look = await loadImage(input.styleImageUrl);
      coverDraw(ctx, look, pad + 8 * u, fy + 8 * u, qrSize - 16 * u, qrSize - 16 * u);
    } catch {
      /* the name alone is enough */
    }
  }
  const textX = pad + (input.styleImageUrl ? qrSize : 16 * u);
  ctx.fillStyle = "#0a0a0a";
  ctx.textAlign = "left";
  ctx.font = `500 ${20 * u}px ${F.sans}`;
  ctx.fillText("My match:", textX, fy + 50 * u);
  ctx.font = `700 ${28 * u}px ${F.sans}`;
  wrapText(ctx, input.styleName, textX, fy + 90 * u, pad + cardW - textX - 10 * u, 32 * u, 2);

  const qr = await QRCode.toDataURL(input.viewUrl, { margin: 1, width: Math.round(qrSize), errorCorrectionLevel: "M" });
  ctx.drawImage(await loadImage(qr), W - pad - qrSize, fy, qrSize, qrSize);

  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  const line = input.config.frameTemplate === "event" && input.config.eventLine ? input.config.eventLine : copy.strip.site;
  ctx.font = `500 ${22 * u}px ${F.mono}`;
  ctx.fillText(line, W / 2, H - 45 * u);

  const url = canvas.toDataURL("image/jpeg", 0.92);
  canvas.width = 0;
  canvas.height = 0;
  return url;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lineH: number, maxLines: number) {
  const words = text.split(/\s+/);
  let line = "";
  let lines = 0;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y + lines * lineH);
      line = w;
      if (++lines >= maxLines) return;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, y + lines * lineH);
}

// ── Printing (PrinterAdapter) ────────────────────────────────────────────────

/**
 * Two copies of the strip side by side on one sheet: a 2x6 strip becomes a
 * 4x6 sheet. One strip for the guest, one for the strip wall or social.
 */
export async function composePrintSheet(strip: string, config: BoothPublicConfig): Promise<{ dataUrl: string; widthIn: number; heightIn: number }> {
  const { widthIn, heightIn, dpi } = config.strip;
  if (config.printLayout === "strip") return { dataUrl: strip, widthIn, heightIn };
  const img = await loadImage(strip);
  const w = Math.round(widthIn * dpi);
  const h = Math.round(heightIn * dpi);
  const c = document.createElement("canvas");
  c.width = w * 2;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0, w, h);
  ctx.drawImage(img, w, 0, w, h);
  const dataUrl = c.toDataURL("image/jpeg", 0.92);
  c.width = 0;
  c.height = 0;
  return { dataUrl, widthIn: widthIn * 2, heightIn };
}

/**
 * Opens the device's own print menu (AirPrint on iPhone and iPad, Mopria or
 * the system print service on Android) with just the sheet on the page.
 * Must be called from a tap. Used by street mode on a phone or tablet.
 */
export function printInPage(sheet: { dataUrl: string; widthIn: number; heightIn: number }): void {
  const root = document.createElement("div");
  root.id = "booth-print-root";
  root.innerHTML = "";
  const img = document.createElement("img");
  img.src = sheet.dataUrl;
  img.alt = "";
  root.appendChild(img);
  const style = document.createElement("style");
  style.textContent = `
    #booth-print-root { display: none }
    @media print {
      @page { size: ${sheet.widthIn}in ${sheet.heightIn}in; margin: 0 }
      html, body { margin: 0 !important; padding: 0 !important; background: #fff !important }
      body > *:not(#booth-print-root) { display: none !important }
      #booth-print-root { display: block !important }
      #booth-print-root img { display: block; width: ${sheet.widthIn}in; height: ${sheet.heightIn}in }
    }`;
  document.head.appendChild(style);
  document.body.appendChild(root);
  const cleanup = () => {
    root.remove();
    style.remove();
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  const go = () => {
    window.print();
    setTimeout(cleanup, 60_000);
  };
  if (img.complete) go();
  else img.onload = go;
}

export interface PrinterAdapter {
  print(stripDataUrl: string, config: BoothPublicConfig): Promise<{ ok: boolean }>;
}

/**
 * Prints through the browser. Run the kiosk browser with silent printing
 * (e.g. Chrome --kiosk-printing) and the photo printer as default.
 * [PLACEHOLDER] a driver-specific adapter once the printer is chosen.
 */
export const browserPrinter: PrinterAdapter = {
  async print(stripIn, config) {
    try {
      const sheet = await composePrintSheet(stripIn, config);
      const strip = sheet.dataUrl;
      const { widthIn, heightIn } = sheet;
      // A back page only makes sense for a single strip on a duplex printer.
      const back = config.printLayout === "strip" ? `<div class="back">${copy.strip.printBack}</div>` : "";
      const frame = document.createElement("iframe");
      frame.style.cssText = "position:fixed;width:0;height:0;border:0;opacity:0";
      document.body.appendChild(frame);
      const doc = frame.contentDocument!;
      doc.open();
      doc.write(`<!doctype html><html><head><style>
        @page { size: ${widthIn}in ${heightIn}in; margin: 0 }
        html,body { margin:0; padding:0 }
        img { display:block; width:${widthIn}in; height:${heightIn}in }
        .back { width:${widthIn}in; height:${heightIn}in; display:flex; align-items:center; justify-content:center;
                font: 12pt Helvetica, Arial, sans-serif; page-break-before: always; text-align:center }
      </style></head><body><img src="${strip}">${back}</body></html>`);
      doc.close();
      await new Promise((r) => setTimeout(r, 300));
      frame.contentWindow!.focus();
      frame.contentWindow!.print();
      setTimeout(() => frame.remove(), 2000);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  },
};

// ── Privacy wipe ─────────────────────────────────────────────────────────────

/** Kiosk-level settings (camera choice) live under this prefix and survive guests. */
export const KIOSK_PREFIX = "qoyl-kiosk:";
const KIOSK_DB = "qoyl-kiosk";

export function stopStreams(streams: (MediaStream | null | undefined)[]) {
  for (const s of streams) s?.getTracks().forEach((t) => t.stop());
}

/**
 * Removes every trace of the guest from this browser, then hard-reloads
 * /booth so no React state, DOM or image buffers survive (brief §3.12).
 */
export async function wipeAndReload(streams: (MediaStream | null | undefined)[] = [], target = "/booth") {
  try {
    stopStreams(streams);
    document.querySelectorAll("canvas").forEach((c) => {
      c.width = 0;
      c.height = 0;
    });
    document.querySelectorAll("video").forEach((v) => {
      v.srcObject = null;
    });
    document.querySelectorAll("input,textarea").forEach((el) => {
      (el as HTMLInputElement).value = "";
    });
    const keep: [string, string][] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (k.startsWith(KIOSK_PREFIX)) keep.push([k, localStorage.getItem(k)!]);
    }
    localStorage.clear();
    keep.forEach(([k, v]) => localStorage.setItem(k, v));
    sessionStorage.clear();
    // Every script-visible cookie. The kiosk pairing cookie is HttpOnly and stays.
    document.cookie.split(";").forEach((c) => {
      const name = c.split("=")[0].trim();
      if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
    });
    const dbs = (await indexedDB.databases?.()) ?? [];
    await Promise.all(
      dbs
        .filter((d) => d.name && d.name !== KIOSK_DB)
        .map((d) => new Promise((r) => { const q = indexedDB.deleteDatabase(d.name!); q.onsuccess = q.onerror = q.onblocked = r; }))
    );
  } finally {
    window.location.replace(target);
  }
}
