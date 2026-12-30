// Browser helpers for the photobooth screen (/booth): saved settings, calls to
// the booth routes, and cutting one person's photo out of a group shot.

export type KioskSettings = {
  /** BOOTH_SECRET_KEY, typed once on this device. Stays in this browser only. */
  key: string;
  /** Event name, for example "brooklyn-popup". Groups sessions in /admin/booth. */
  event: string;
  /** 4 digits that staff type to confirm payment or open the staff menu. */
  pin: string;
  /** "user" is the front camera (a mounted iPad facing guests), "environment" the back one. */
  camera: "user" | "environment";
};

const STORAGE_KEY = "qoyl-booth-settings";

export function loadSettings(): KioskSettings | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<KioskSettings>;
    if (!s.key || !s.pin) return null;
    return { key: s.key, event: s.event ?? "", pin: s.pin, camera: s.camera === "environment" ? "environment" : "user" };
  } catch {
    return null;
  }
}

export function saveSettings(s: KioskSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Private browsing can block storage; the booth then asks again after a reload.
  }
}

export function clearSettings() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ApiResult = { ok: boolean; status: number; data: any };

/** Calls a booth route with the booth key. Never throws; a network failure comes back as status 0. */
export async function boothApi(
  path: string,
  key: string,
  opts: { method?: "GET" | "POST"; body?: unknown; timeoutMs?: number } = {}
): Promise<ApiResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 60000);
  try {
    const res = await fetch(path, {
      method: opts.method ?? (opts.body ? "POST" : "GET"),
      headers: { "x-booth-key": key, ...(opts.body ? { "Content-Type": "application/json" } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: {} };
  } finally {
    clearTimeout(timer);
  }
}

/** Draws the current camera frame to a JPEG. Mirrored when asked, so it matches what people saw on screen. */
export function captureFrame(video: HTMLVideoElement, mirror: boolean): string {
  const w = video.videoWidth;
  const h = video.videoHeight;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  if (mirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, w, h);
  return canvas.toDataURL("image/jpeg", 0.9);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image failed to load"));
    img.src = src;
  });
}

/** Where to cut for person `index` of `count` standing left to right. Pure, so it can be tested. */
export function cropBox(width: number, height: number, index: number, count: number) {
  let cropW: number;
  let centerX: number;
  if (count <= 1) {
    // A 4:3 piece, so long or big hair has room.
    cropW = Math.min(width, (height * 4) / 3);
    centerX = width / 2;
  } else {
    // 3:4 portrait, or the person's whole column when that is wider (two people).
    const column = width / count;
    cropW = Math.min(width, Math.max(height * 0.75, column * 1.15));
    centerX = column * (index + 0.5);
  }
  const x = Math.max(0, Math.min(width - cropW, centerX - cropW / 2));
  return { x, y: 0, w: cropW, h: height };
}

/**
 * How opaque a styled cutout is across its width when blended back into the
 * group photo: fully opaque inside the person's own column, fading out over
 * `feather` pixels at the edges that touch a neighbor (or the open background),
 * and fully opaque where the cutout reaches the edge of the photo.
 * Returns [position 0..1, alpha 0..1] pairs for a horizontal gradient.
 */
export function maskStops(
  width: number,
  box: { x: number; w: number },
  index: number,
  count: number,
  feather: number
): [number, number][] {
  const colL = count <= 1 ? box.x : (width / count) * index;
  const colR = count <= 1 ? box.x + box.w : (width / count) * (index + 1);
  const f = Math.max(1, Math.min(feather, box.w * 0.2));
  const pos = (x: number) => Math.max(0, Math.min(1, (x - box.x) / box.w));
  const stops: [number, number][] = [];
  if (colL <= 0 || box.x <= 0) stops.push([0, 1]);
  else {
    stops.push([pos(colL - f), 0]);
    stops.push([pos(colL + f), 1]);
  }
  const touchesRight = colR >= width || box.x + box.w >= width;
  if (touchesRight) stops.push([1, 1]);
  else {
    stops.push([pos(colR - f), 1]);
    stops.push([pos(colR + f), 0]);
  }
  return stops;
}

/** Cuts one person out of a group photo (a JPEG data URL) and returns a smaller JPEG data URL. */
export async function cropPerson(photo: string, index: number, count: number): Promise<string> {
  const img = await loadImage(photo);
  const box = cropBox(img.naturalWidth, img.naturalHeight, index, count);
  const scale = Math.min(1, 1280 / box.h);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(box.w * scale);
  canvas.height = Math.round(box.h * scale);
  canvas.getContext("2d")!.drawImage(img, box.x, box.y, box.w, box.h, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.9);
}

/**
 * Puts each person's styled cutout back into the group photo, so one shot shows
 * everyone with their own look. `styled[i]` is person i's styled cutout (a data
 * URL) or null when that try-on did not work, in which case they stay as photographed.
 */
export async function compositeGroup(base: string, count: number, styled: (string | null)[]): Promise<string> {
  const img = await loadImage(base);
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const ctx = out.getContext("2d")!;
  ctx.drawImage(img, 0, 0);

  for (let i = 0; i < count; i++) {
    const src = styled[i];
    if (!src) continue;
    const piece = await loadImage(src);
    const box = cropBox(W, H, i, count);
    const tmp = document.createElement("canvas");
    tmp.width = Math.round(box.w);
    tmp.height = H;
    const t = tmp.getContext("2d")!;
    t.drawImage(piece, 0, 0, tmp.width, tmp.height);
    const grad = t.createLinearGradient(0, 0, tmp.width, 0);
    for (const [pos, alpha] of maskStops(W, box, i, count, Math.min(70, W * 0.04))) {
      grad.addColorStop(pos, `rgba(0,0,0,${alpha})`);
    }
    t.globalCompositeOperation = "destination-in";
    t.fillStyle = grad;
    t.fillRect(0, 0, tmp.width, tmp.height);
    ctx.drawImage(tmp, box.x, 0);
  }
  return out.toDataURL("image/jpeg", 0.9);
}
