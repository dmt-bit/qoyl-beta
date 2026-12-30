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
    cropW = Math.min(width, height * 0.75);
    centerX = width / 2;
  } else {
    const column = width / count;
    cropW = Math.min(width, Math.max(column * 1.4, height * 0.5));
    centerX = column * (index + 0.5);
  }
  const x = Math.max(0, Math.min(width - cropW, centerX - cropW / 2));
  return { x, y: 0, w: cropW, h: height };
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
