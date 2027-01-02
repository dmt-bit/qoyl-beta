"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { KIOSK_PREFIX, copy, fmt } from "@/lib/booth/client";

export const CAMERA_KEY = `${KIOSK_PREFIX}cameraId`;

// Frame aspect used for each cut (wide frames stacked on a 2x6 strip).
const ASPECT = 4 / 3;

/**
 * Life4Cuts-style capture: live preview, countdown, N cuts, a short review
 * after each with Keep / Retake. Frames are returned as JPEG data URLs and
 * never written to storage on the device.
 */
export default function Camera({
  shots,
  retakesPerShot,
  countdownSeconds,
  styleName,
  stylize,
  facing = "user",
  allowFlip = false,
  onStream,
  onDone,
}: {
  shots: number;
  retakesPerShot: number;
  countdownSeconds: number;
  styleName: string;
  /** "environment" = the back camera (street mode: you point it at the guest). */
  facing?: "user" | "environment";
  allowFlip?: boolean;
  /** Sends one shot to the server; resolves with the shot in the chosen hairstyle. */
  stylize: (frameIndex: number, dataUrl: string) => Promise<{ dataUrl: string; failed: boolean }>;
  onStream: (s: MediaStream | null) => void;
  onDone: (frames: string[]) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const framesRef = useRef<string[]>([]);
  const [error, setError] = useState(false);
  const [started, setStarted] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [review, setReview] = useState<string | null>(null);
  const [shotIndex, setShotIndex] = useState(0);
  const [retakesLeft, setRetakesLeft] = useState(retakesPerShot);
  const [flash, setFlash] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">(facing);
  const mirror = facingMode === "user";
  const [applying, setApplying] = useState(false);
  const [styleFailed, setStyleFailed] = useState(false);
  const originalRef = useRef<string | null>(null);
  const shotRef = useRef(0);
  shotRef.current = shotIndex;

  const applyLook = useCallback(
    async (original: string) => {
      setApplying(true);
      setStyleFailed(false);
      const r = await stylize(shotRef.current, original).catch(() => ({ dataUrl: original, failed: true }));
      setReview(r.dataUrl);
      setStyleFailed(r.failed);
      setApplying(false);
    },
    [stylize]
  );

  const open = useCallback(async () => {
    setError(false);
    try {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      const deviceId = facingMode === "user" ? localStorage.getItem(CAMERA_KEY) || undefined : undefined;
      const stream = await navigator.mediaDevices.getUserMedia({
        video: deviceId ? { deviceId: { exact: deviceId } } : { width: { ideal: 1920 }, height: { ideal: 1440 }, facingMode },
        audio: false,
      });
      streamRef.current = stream;
      onStream(stream);
      stream.getVideoTracks()[0]?.addEventListener("ended", () => setError(true));
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch {
      setError(true);
    }
  }, [onStream, facingMode]);

  useEffect(() => {
    open();
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      onStream(null);
    };
  }, [open, onStream]);

  const grab = useCallback((): string | null => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return null;
    const vw = v.videoWidth;
    const vh = v.videoHeight;
    let sw = vw;
    let sh = vw / ASPECT;
    if (sh > vh) {
      sh = vh;
      sw = vh * ASPECT;
    }
    const c = document.createElement("canvas");
    c.width = Math.round(sw);
    c.height = Math.round(sh);
    const ctx = c.getContext("2d")!;
    // Front camera: mirror so the photo matches what the guest saw.
    if (mirror) {
      ctx.translate(c.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(v, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, c.width, c.height);
    const url = c.toDataURL("image/jpeg", 0.9);
    c.width = 0;
    c.height = 0;
    return url;
  }, [mirror]);

  const runCountdown = useCallback(() => {
    let n = countdownSeconds;
    setCount(n);
    const t = setInterval(() => {
      n -= 1;
      if (n > 0) setCount(n);
      else {
        clearInterval(t);
        setCount(null);
        setFlash(true);
        setTimeout(() => setFlash(false), 180);
        const f = grab();
        if (!f) return setError(true);
        originalRef.current = f;
        setReview(f);
        applyLook(f);
      }
    }, 1000);
  }, [countdownSeconds, grab, applyLook]);

  const keep = useCallback(() => {
    if (!review) return;
    framesRef.current = [...framesRef.current, review];
    originalRef.current = null;
    setReview(null);
    setStyleFailed(false);
    const next = shotIndex + 1;
    if (next >= shots) {
      const frames = framesRef.current;
      framesRef.current = [];
      onDone(frames);
      return;
    }
    setShotIndex(next);
    setRetakesLeft(retakesPerShot);
    setTimeout(runCountdown, 600);
  }, [review, shotIndex, shots, retakesPerShot, runCountdown, onDone]);

  // Auto-keep after a short review so the line keeps moving (not while
  // the look is still being applied, and not after a failed attempt).
  useEffect(() => {
    if (!review || applying || styleFailed) return;
    const t = setTimeout(keep, 5000);
    return () => clearTimeout(t);
  }, [review, applying, styleFailed, keep]);

  if (error) {
    return (
      <div className="flex flex-col items-center gap-6 text-center p-10">
        <p className="text-2xl max-w-xl">{copy.capture.cameraError}</p>
        <button className="rounded-full bg-cream text-dark px-10 py-5 text-2xl font-semibold" onClick={open}>
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-6 w-full">
      <div className="relative w-full max-w-4xl aspect-[4/3] rounded-3xl overflow-hidden bg-black">
        <video ref={videoRef} playsInline muted className={`absolute inset-0 w-full h-full object-cover ${mirror ? "-scale-x-100" : ""}`} />
        {review && <img src={review} alt="Your last shot" className={`absolute inset-0 w-full h-full object-cover transition ${applying ? "blur-sm brightness-75" : ""}`} />}
        {applying && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4">
            <div className="h-16 w-16 rounded-full border-4 border-cream/30 border-t-cream animate-spin" />
            <p className="text-3xl font-semibold drop-shadow-lg">{fmt(copy.capture.applying, { style: styleName })}</p>
          </div>
        )}
        {count !== null && (
          <div className="absolute inset-0 flex items-center justify-center text-[12rem] font-display font-bold drop-shadow-lg">
            {count}
          </div>
        )}
        {flash && <div className="absolute inset-0 bg-white" />}
        {allowFlip && !started && (
          <button
            type="button"
            aria-label="Switch camera"
            onClick={() => setFacingMode((f) => (f === "user" ? "environment" : "user"))}
            className="absolute top-4 right-4 h-12 w-12 rounded-full bg-dark/70 flex items-center justify-center"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h3l2-2h6l2 2h3v12H4z" /><path d="M9 13a3 3 0 0 0 5.2 2M15 11a3 3 0 0 0-5.2-2" /></svg>
          </button>
        )}
        {started && (
          <div className="absolute top-4 left-4 rounded-full bg-dark/70 px-4 py-2 text-xl">
            {fmt(copy.capture.shotOf, { n: shotIndex + 1, total: shots })}
          </div>
        )}
      </div>

      {!started && (
        <>
          <p className="text-xl text-cream/80">{copy.capture.prep}</p>
          <button
            className="rounded-full bg-cream text-dark px-16 py-6 text-3xl font-semibold"
            onClick={() => {
              setStarted(true);
              runCountdown();
            }}
          >
            {copy.capture.start}
          </button>
        </>
      )}

      {review && styleFailed && !applying && (
        <div className="flex flex-col items-center gap-4">
          <p className="text-2xl">{copy.capture.tryFailed}</p>
          <div className="flex gap-4">
            <button className="rounded-full border-2 border-cream px-10 py-5 text-2xl" onClick={keep}>
              {copy.capture.keepOriginal}
            </button>
            <button
              className="rounded-full bg-cream text-dark px-10 py-5 text-2xl font-semibold"
              onClick={() => originalRef.current && applyLook(originalRef.current)}
            >
              {copy.capture.tryAgain}
            </button>
          </div>
        </div>
      )}

      {review && !applying && !styleFailed && (
        <div className="flex gap-4">
          {retakesLeft > 0 && (
            <button
              className="rounded-full border-2 border-cream px-10 py-5 text-2xl"
              onClick={() => {
                setReview(null);
                setRetakesLeft((r) => r - 1);
                setTimeout(runCountdown, 300);
              }}
            >
              {copy.capture.retake}
            </button>
          )}
          <button className="rounded-full bg-cream text-dark px-10 py-5 text-2xl font-semibold" onClick={keep}>
            {copy.capture.keep}
          </button>
        </div>
      )}
    </div>
  );
}
