"use client";

// Street mode on the photographer's phone or iPad:
// New guest -> QR -> guest signs up on their own phone -> 4 shots with the
// back camera -> strip -> print through the device's print menu -> wipe.

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import type { BoothPublicConfig } from "@/lib/booth/config";
import type { BoothStyle } from "@/lib/booth/types";
import { boothPost, composePrintSheet, composeStrip, copy, fmt, printInPage, wipeAndReload } from "@/lib/booth/client";
import Camera from "../_components/Camera";

const S = copy.street;
const primary = "w-full rounded-full bg-cream text-dark py-5 text-xl font-semibold disabled:opacity-30 active:scale-[0.99]";
const secondary = "w-full rounded-full border-2 border-cream/50 py-4 text-lg";

type Step =
  | { kind: "loading" }
  | { kind: "pair" }
  | { kind: "home" }
  | { kind: "invite"; inviteId: string; qr: string; expired: boolean }
  | { kind: "ready"; sessionId: string; style: BoothStyle; maskedEmail: string }
  | { kind: "shoot"; sessionId: string; style: BoothStyle; maskedEmail: string }
  | { kind: "making"; sessionId: string; maskedEmail: string; error?: boolean }
  | { kind: "result"; sessionId: string; strip: string; maskedEmail: string; emailed: boolean };

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-[100dvh] flex flex-col items-center px-5 pt-6 pb-8">
      <div className="w-full max-w-xl flex flex-col gap-5 flex-1">
        <span className="font-display text-3xl font-bold">qoyl</span>
        {children}
      </div>
    </main>
  );
}

export default function StreetMode() {
  const [cfg, setCfg] = useState<BoothPublicConfig | null>(null);
  const [step, setStep] = useState<Step>({ kind: "loading" });
  const streamRef = useRef<MediaStream | null>(null);
  const keys = useRef({ compose: "", strip: "", deliver: "" });

  useEffect(() => {
    fetch("/api/booth/config", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        setCfg(d.config);
        setStep(d.paired ? { kind: "home" } : { kind: "pair" });
      })
      .catch(() => setStep({ kind: "pair" }));
  }, []);

  const sessionId = "sessionId" in step ? step.sessionId : null;

  const finishGuest = useCallback(() => {
    const done = () => wipeAndReload([streamRef.current], "/booth/street");
    if (sessionId) boothPost("reset", { sessionId }).catch(() => {}).finally(done);
    else done();
  }, [sessionId]);

  const newGuest = useCallback(async () => {
    const r = await fetch("/api/booth/street/invite", { method: "POST" });
    if (!r.ok) return;
    const d = await r.json();
    const qr = await QRCode.toDataURL(d.joinUrl, { margin: 1, width: 640, errorCorrectionLevel: "M" });
    keys.current = { compose: crypto.randomUUID(), strip: crypto.randomUUID(), deliver: crypto.randomUUID() };
    setStep({ kind: "invite", inviteId: d.inviteId, qr, expired: false });
  }, []);

  // Wait for the guest to finish signing up on their own phone.
  const inviteId = step.kind === "invite" && !step.expired ? step.inviteId : null;
  useEffect(() => {
    if (!inviteId) return;
    let stop = false;
    const tick = async () => {
      const r = await fetch(`/api/booth/street/invite?id=${inviteId}`, { cache: "no-store" }).catch(() => null);
      const d = r?.ok ? await r.json() : null;
      if (stop || !d) return;
      if (d.status === "joined" && d.style) {
        setStep({ kind: "ready", sessionId: d.sessionId, style: d.style, maskedEmail: d.maskedEmail });
        return;
      }
      if (d.status === "expired") {
        setStep((s) => (s.kind === "invite" ? { ...s, expired: true } : s));
        return;
      }
      setTimeout(tick, 2000);
    };
    tick();
    return () => {
      stop = true;
    };
  }, [inviteId]);

  const stylize = useCallback(
    async (frameIndex: number, dataUrl: string) => {
      if (!sessionId) return { dataUrl, failed: true };
      try {
        const r = await boothPost<{ dataUrl: string }>("tryon", { sessionId, frameIndex, dataUrl });
        return { dataUrl: r.dataUrl, failed: false };
      } catch {
        return { dataUrl, failed: !!cfg?.liveTryOn };
      }
    },
    [sessionId, cfg?.liveTryOn]
  );

  const makeStrip = useCallback(
    async (frames: string[], s: Extract<Step, { kind: "shoot" }>) => {
      if (!cfg) return;
      setStep({ kind: "making", sessionId: s.sessionId, maskedEmail: s.maskedEmail });
      try {
        const { viewUrl } = await boothPost<{ viewUrl: string }>("compose", { sessionId: s.sessionId }, keys.current.compose);
        const strip = await composeStrip({ frames, styleName: s.style.name, styleImageUrl: s.style.imageUrl, viewUrl, config: cfg });
        frames.length = 0;
        await boothPost("capture-upload", { sessionId: s.sessionId, kind: "strip", dataUrl: strip }, keys.current.strip);
        setStep({ kind: "result", sessionId: s.sessionId, strip, maskedEmail: s.maskedEmail, emailed: false });
        await boothPost("deliver", { sessionId: s.sessionId }, keys.current.deliver);
        setStep((cur) => (cur.kind === "result" ? { ...cur, emailed: true } : cur));
      } catch {
        setStep({ kind: "making", sessionId: s.sessionId, maskedEmail: s.maskedEmail, error: true });
      }
    },
    [cfg]
  );

  if (!cfg || step.kind === "loading") return <Shell><p className="text-lg">Loading…</p></Shell>;
  if (step.kind === "pair") return <PairForm onPaired={() => setStep({ kind: "home" })} />;

  if (step.kind === "home")
    return (
      <Shell>
        <div className="flex-1 flex flex-col justify-center gap-6 text-center">
          <h1 className="font-display text-4xl font-semibold normal-case">Street mode</h1>
          <p className="text-lg text-cream/70">Free strips for social. Adults only. The guest signs up on their own phone.</p>
          <button type="button" className={primary} onClick={newGuest}>{S.newGuest}</button>
        </div>
      </Shell>
    );

  if (step.kind === "invite")
    return (
      <Shell>
        <div className="flex-1 flex flex-col items-center justify-center gap-5 text-center">
          <h1 className="font-display text-3xl font-semibold normal-case">{S.scanTitle}</h1>
          <p className="text-lg text-cream/75">{S.scanBody}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={step.qr} alt="QR code to sign up" data-testid="join-qr" className={`w-full max-w-xs rounded-2xl bg-white p-3 ${step.expired ? "opacity-20" : ""}`} />
          <p className="text-base text-cream/70">{step.expired ? S.expired : S.waiting}</p>
          {step.expired ? (
            <button type="button" className={primary} onClick={newGuest}>{S.newGuest}</button>
          ) : (
            <button type="button" className={secondary} onClick={() => setStep({ kind: "home" })}>{S.cancel}</button>
          )}
        </div>
      </Shell>
    );

  if (step.kind === "ready")
    return (
      <Shell>
        <div className="flex-1 flex flex-col justify-center gap-5">
          <h1 className="font-display text-4xl font-semibold normal-case">{S.ready}</h1>
          <div className="flex items-center gap-4 rounded-2xl bg-cream/10 p-4">
            <div className="h-24 w-20 shrink-0 rounded-xl overflow-hidden bg-cream/10 flex items-center justify-center">
              {step.style.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={step.style.imageUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="text-xs text-center px-1">{step.style.name}</span>
              )}
            </div>
            <div>
              <p className="text-sm uppercase tracking-wider text-cream/60">{S.lookLabel}</p>
              <p className="text-2xl font-semibold normal-case">{step.style.name}</p>
              <p className="text-base text-cream/60">{step.maskedEmail}</p>
            </div>
          </div>
          <p className="text-base text-cream/70">{copy.capture.prep}</p>
          <button type="button" className={primary} onClick={() => setStep({ ...step, kind: "shoot" })}>{S.start}</button>
          <button type="button" className={secondary} onClick={finishGuest}>{S.cancel}</button>
        </div>
      </Shell>
    );

  if (step.kind === "shoot")
    return (
      <main className="min-h-[100dvh] flex flex-col items-center gap-4 px-3 pt-4 pb-6">
        <p className="text-lg text-cream/75 normal-case">{fmt(copy.strip.match, { style: step.style.name })}</p>
        <Camera
          styleName={step.style.name}
          stylize={stylize}
          facing="environment"
          allowFlip
          shots={cfg.shotsPerStrip}
          retakesPerShot={cfg.retakesPerShot}
          countdownSeconds={cfg.countdownSeconds}
          onStream={(s) => (streamRef.current = s)}
          onDone={(frames) => makeStrip(frames, step)}
        />
      </main>
    );

  if (step.kind === "making")
    return (
      <Shell>
        <div className="flex-1 flex flex-col justify-center gap-5 text-center">
          <h1 className="font-display text-3xl font-semibold normal-case">{step.error ? "That didn't finish." : S.making}</h1>
          {step.error && <button type="button" className={secondary} onClick={finishGuest}>{S.next}</button>}
        </div>
      </Shell>
    );

  return (
    <Shell>
      <div className="flex flex-col items-center gap-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={step.strip} alt="The guest's photo strip" className="h-[52vh] rounded-lg shadow-2xl" />
        <button
          type="button"
          className={primary}
          onClick={async () => printInPage(await composePrintSheet(step.strip, cfg))}
        >
          {S.print}
        </button>
        <p className="text-sm text-cream/65 text-center">{S.printHelp}</p>
        <p className="text-base text-center">{step.emailed ? fmt(S.emailed, { email: step.maskedEmail }) : "Sending their digital strip…"}</p>
        <button type="button" className={secondary} onClick={finishGuest}>{S.next}</button>
      </div>
    </Shell>
  );
}

function PairForm({ onPaired }: { onPaired: () => void }) {
  const [pin, setPin] = useState("");
  const [err, setErr] = useState(false);
  return (
    <Shell>
      <form
        className="flex-1 flex flex-col justify-center gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await fetch("/api/booth/kiosk", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ pin, kioskName: "street-1" }),
          });
          if (r.ok) onPaired();
          else {
            setErr(true);
            setPin("");
          }
        }}
      >
        <h1 className="font-display text-3xl font-semibold normal-case">Set up this phone</h1>
        <label className="flex flex-col gap-2">
          <span className="text-lg">Staff PIN</span>
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            className="rounded-xl bg-cream/10 border-2 border-cream/30 px-4 py-3 text-2xl tracking-[0.4em]"
          />
        </label>
        {err && <p className="text-amber">That PIN didn&apos;t work.</p>}
        <button type="submit" className={primary} disabled={pin.length < 4}>Pair this phone</button>
      </form>
    </Shell>
  );
}
