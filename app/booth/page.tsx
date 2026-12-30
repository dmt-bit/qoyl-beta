/* eslint-disable @next/next/no-img-element */
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  BOOTH_COLORS,
  BOOTH_LOOKS,
  BOOTH_VIBES,
  type BoothColor,
  type BoothLook,
  type BoothVibe,
} from "@/lib/boothLooks";
import { boothApi, clearSettings, cropPerson, loadSettings, saveSettings, type KioskSettings } from "@/lib/booth/kioskClient";
import { useCamera } from "@/components/booth/useCamera";
import { BoothPrintRoot, BoothSheet, type SheetData } from "@/components/booth/BoothPrint";

// The screen for the iPad at the pop-up: qoyl.live/booth
//
// attract > how many people > look and color for each person > staff confirms
// payment > pose for four group photos > try-on for each person > reveal and
// print. Each person's strip carries a QR that opens their own Style Match
// cart (qoyl.live/c/<code>), whether or not they have an account yet.

const PRICE_PER_PERSON = 5;
const IDLE_RESET_MS = 90_000;
const REVEAL_RESET_MS = 4 * 60_000;

type Step = "setup" | "attract" | "party" | "look" | "color" | "pay" | "pose" | "making" | "solo" | "reveal";
type Pick = { look: BoothLook | null; color: BoothColor | null; noStyle: boolean };
type Guest = { position: number; short_code: string; url: string; no_style: boolean };
type Status = "queued" | "uploading" | "working" | "done" | "needs_solo" | "failed";
type Result = { status: Status; tryonUrl: string | null; face: string | null };

const emptyPick = (): Pick => ({ look: null, color: null, noStyle: false });
const sample = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

export default function BoothPage() {
  const [settings, setSettings] = useState<KioskSettings | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [step, setStep] = useState<Step>("setup");
  const [partySize, setPartySize] = useState(1);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [current, setCurrent] = useState(0);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [shots, setShots] = useState<string[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [qr, setQr] = useState<Record<string, string>>({});
  const [soloQueue, setSoloQueue] = useState<number[]>([]);
  const [banner, setBanner] = useState<string | null>(null);
  const [pinFor, setPinFor] = useState<null | "pay" | "comp" | "staff">(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const s = loadSettings();
    setSettings(s);
    setStep(s ? "attract" : "setup");
    setLoaded(true);
  }, []);

  // The ref always holds the latest results, so code that waits on several
  // try-ons at once can read the final outcome without depending on a render.
  const resultsRef = useRef<Result[]>([]);
  const writeResults = useCallback((next: Result[]) => {
    resultsRef.current = next;
    setResults(next);
  }, []);
  const updateResult = useCallback(
    (i: number, patch: Partial<Result>) => {
      writeResults(resultsRef.current.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
    },
    [writeResults]
  );

  const startOver = useCallback(() => {
    setPartySize(1);
    setPicks([]);
    setCurrent(0);
    setSessionId(null);
    setGuests([]);
    setShots([]);
    writeResults([]);
    setQr({});
    setSoloQueue([]);
    setBanner(null);
    setPinFor(null);
    setBusy(false);
    setStep("attract");
  }, [writeResults]);

  // Back to the start screen if nobody touches it while choosing, or after a while on the reveal.
  const lastTouch = useRef(Date.now());
  useEffect(() => {
    const touch = () => (lastTouch.current = Date.now());
    window.addEventListener("pointerdown", touch);
    return () => window.removeEventListener("pointerdown", touch);
  }, []);
  useEffect(() => {
    const limit = step === "reveal" ? REVEAL_RESET_MS : ["party", "look", "color"].includes(step) ? IDLE_RESET_MS : 0;
    if (!limit) return;
    lastTouch.current = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - lastTouch.current > limit) startOver();
    }, 5000);
    return () => clearInterval(timer);
  }, [step, startOver]);


  if (!loaded) return <Shell />;

  const key = settings?.key ?? "";

  // ---- steps ----

  function choosePartySize(n: number) {
    setPartySize(n);
    setPicks(Array.from({ length: n }, emptyPick));
    setCurrent(0);
    setStep("look");
  }

  function setPick(i: number, patch: Partial<Pick>) {
    setPicks((prev) => prev.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  }

  function nextPerson() {
    if (current + 1 < partySize) {
      setCurrent(current + 1);
      setStep("look");
    } else {
      setStep("pay");
    }
  }

  function backFrom(from: "look" | "color") {
    if (from === "color") return setStep("look");
    if (current === 0) return setStep("party");
    setCurrent(current - 1);
    setStep("color");
  }

  async function startSession(status: "paid" | "comped") {
    if (!settings) return;
    setBusy(true);
    setBanner(null);
    const res = await boothApi("/api/booth/session", key, {
      body: {
        event: settings.event || undefined,
        payment_status: status,
        payment_ref: "staff-confirmed",
        party: picks.map((p) => ({ look_id: p.look?.id, color_id: p.color?.id ?? null, no_style: p.noStyle })),
      },
    });
    setBusy(false);
    if (!res.ok) {
      setBanner(
        res.status === 401
          ? "The booth key was not accepted. Open Staff and check the setup."
          : res.status === 0
            ? "No connection. Check the wifi and try again."
            : res.data?.error ?? "Could not start the session."
      );
      return;
    }
    const list: Guest[] = res.data.guests;
    setSessionId(res.data.session_id);
    setGuests(list);
    const codes: Record<string, string> = {};
    await Promise.all(
      list.map(async (g) => {
        codes[g.short_code] = await QRCode.toDataURL(g.url, { margin: 1, width: 480, errorCorrectionLevel: "M" });
      })
    );
    setQr(codes);
    setStep("pose");
  }

  async function processPerson(i: number, sid: string, photo: string) {
    updateResult(i, { status: "uploading", face: photo, tryonUrl: null });
    const up = await boothApi("/api/booth/photo", key, { body: { session_id: sid, position: i + 1, image_base64: photo } });
    if (!up.ok) return updateResult(i, { status: "failed" });
    for (let attempt = 0; attempt < 2; attempt++) {
      updateResult(i, { status: "working" });
      const r = await boothApi("/api/booth/tryon", key, { body: { session_id: sid, position: i + 1 }, timeoutMs: 70000 });
      if (r.ok && r.data?.ok) return updateResult(i, { status: "done", tryonUrl: r.data.tryon_url ?? null });
      if (r.data?.tryon_status === "needs_solo") return updateResult(i, { status: "needs_solo" });
    }
    updateResult(i, { status: "failed" });
  }

  async function runMaking(groupShots: string[], list: Guest[], sid: string) {
    setShots(groupShots);
    writeResults(list.map((g) => ({ status: g.no_style ? "done" : "queued", tryonUrl: null, face: null }) as Result));
    setStep("making");
    const faceSource = groupShots[1] ?? groupShots[0];
    await Promise.all(
      list.map(async (g, i) => {
        if (g.no_style) return;
        try {
          const face = await cropPerson(faceSource, i, list.length);
          await processPerson(i, sid, face);
        } catch {
          updateResult(i, { status: "failed" });
        }
      })
    );
    const needSolo = resultsRef.current.map((r, i) => (r.status === "needs_solo" ? i : -1)).filter((i) => i >= 0);
    if (needSolo.length > 0) {
      setSoloQueue(needSolo);
      setStep("solo");
    } else {
      setStep("reveal");
    }
  }

  async function handleSolo(photo: string) {
    if (!sessionId) return;
    const i = soloQueue[0];
    await processPerson(i, sessionId, photo);
    // A second "needs solo" would loop forever; treat it as a failure the person can retry or skip.
    if (resultsRef.current[i]?.status === "needs_solo") updateResult(i, { status: "failed" });
    const rest = soloQueue.slice(1);
    setSoloQueue(rest);
    if (rest.length === 0) setStep("reveal");
  }

  async function retryPerson(i: number) {
    const r = resultsRef.current[i];
    if (!sessionId || !r?.face) return;
    await processPerson(i, sessionId, r.face);
  }

  // ---- print data ----
  const sheets: SheetData[] = guests.map((g, i) => {
    const p = picks[i];
    const lookLine = p?.look ? (p.color ? `${p.look.name} in ${p.color.label}` : p.look.name) : null;
    return {
      name: `Person ${i + 1}`,
      groupPhotos: shots,
      tryonUrl: results[i]?.tryonUrl ?? null,
      lookLine,
      qr: qr[g.short_code] ?? "",
      code: g.short_code,
      noStyle: g.no_style,
    };
  });

  // ---- render ----
  return (
    <>
    <Shell>
      {banner && step !== "setup" && (
        <div className="absolute inset-x-0 top-0 z-30 bg-red px-6 py-3 text-center text-base font-medium text-cream" role="alert">
          {banner}
          <button type="button" onClick={() => setBanner(null)} className="ml-4 underline">
            Dismiss
          </button>
        </div>
      )}

      {step === "setup" && (
        <SetupScreen
          initial={settings}
          onCancel={settings ? () => setStep("attract") : undefined}
          onSaved={(s) => {
            saveSettings(s);
            setSettings(s);
            startOver();
          }}
        />
      )}

      {step === "attract" && <AttractScreen onStart={() => setStep("party")} onStaff={() => setPinFor("staff")} />}

      {step === "party" && <PartyScreen onChoose={choosePartySize} />}

      {step === "look" && (
        <LookScreen
          person={current + 1}
          total={partySize}
          onBack={() => backFrom("look")}
          onPick={(look) => {
            setPick(current, { look, noStyle: false });
            setStep("color");
          }}
          onSurprise={() => {
            setPick(current, { look: sample(BOOTH_LOOKS), color: sample(BOOTH_COLORS), noStyle: false });
            nextPerson();
          }}
          onNoStyle={() => {
            setPick(current, { look: null, color: null, noStyle: true });
            nextPerson();
          }}
        />
      )}

      {step === "color" && picks[current]?.look && (
        <ColorScreen
          person={current + 1}
          total={partySize}
          look={picks[current].look!}
          onBack={() => backFrom("color")}
          onDone={(color) => {
            setPick(current, { color });
            nextPerson();
          }}
        />
      )}

      {step === "pay" && (
        <PayScreen
          picks={picks}
          busy={busy}
          onBack={() => {
            setCurrent(partySize - 1);
            setStep(picks[partySize - 1]?.noStyle ? "look" : "color");
          }}
          onStaffPaid={() => setPinFor("pay")}
          onStaffComp={() => setPinFor("comp")}
        />
      )}

      {step === "pose" && settings && (
        <PoseScreen
          facing={settings.camera}
          picks={picks}
          onDone={(photos) => sessionId && runMaking(photos, guests, sessionId)}
        />
      )}

      {step === "making" && <MakingScreen picks={picks} results={results} />}

      {step === "solo" && soloQueue.length > 0 && settings && (
        <SoloScreen
          key={soloQueue[0]}
          facing={settings.camera}
          person={soloQueue[0] + 1}
          onCapture={handleSolo}
          onSkip={() => {
            const i = soloQueue[0];
            updateResult(i, { status: "failed" });
            const rest = soloQueue.slice(1);
            setSoloQueue(rest);
            if (rest.length === 0) setStep("reveal");
          }}
        />
      )}

      {step === "reveal" && (
        <RevealScreen
          picks={picks}
          results={results}
          sheets={sheets}
          onRetry={retryPerson}
          onPrint={() => window.print()}
          onDone={startOver}
        />
      )}

      {pinFor && settings && (
        <PinModal
          pin={settings.pin}
          title={pinFor === "staff" ? "Staff menu" : pinFor === "comp" ? "Staff: free session" : "Staff: payment received"}
          onCancel={() => setPinFor(null)}
          onOk={() => {
            const which = pinFor;
            setPinFor(null);
            if (which === "staff") setStep("setup");
            else startSession(which === "comp" ? "comped" : "paid");
          }}
        />
      )}

    </Shell>
    {sheets.length > 0 && qr[sheets[0].code] && <BoothPrintRoot sheets={sheets} />}
    </>
  );
}

// ---------------------------------------------------------------------------

function Shell({ children }: { children?: React.ReactNode }) {
  return (
    <div className="booth-screen fixed inset-0 z-[100] overflow-y-auto bg-cream text-dark" style={{ touchAction: "manipulation" }}>
      {children}
    </div>
  );
}

const btnPrimary =
  "bg-dark px-8 py-5 text-xl font-semibold text-cream transition-colors active:bg-bronze2 disabled:opacity-40";
const btnGhost = "border-2 border-dark px-6 py-4 text-lg font-semibold text-dark active:bg-warm disabled:opacity-40";

function Header({ title, sub, onBack }: { title: string; sub?: string; onBack?: () => void }) {
  return (
    <div className="flex items-start gap-4 px-8 pt-8">
      {onBack && (
        <button type="button" onClick={onBack} className="shrink-0 border-2 border-dark px-4 py-2 text-lg font-semibold">
          Back
        </button>
      )}
      <div>
        <h1 className="font-display text-4xl font-semibold leading-tight">{title}</h1>
        {sub && <p className="mt-1 text-lg text-dark/60">{sub}</p>}
      </div>
    </div>
  );
}

// ---- setup -----------------------------------------------------------------

function SetupScreen({
  initial,
  onSaved,
  onCancel,
}: {
  initial: KioskSettings | null;
  onSaved: (s: KioskSettings) => void;
  onCancel?: () => void;
}) {
  const [key, setKey] = useState(initial?.key ?? "");
  const [event, setEvent] = useState(initial?.event ?? "");
  const [pin, setPin] = useState(initial?.pin ?? "");
  const [camera, setCamera] = useState<"user" | "environment">(initial?.camera ?? "user");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\d{4}$/.test(pin)) return setError("The staff PIN must be 4 digits.");
    if (key.trim().length < 16) return setError("Paste the booth key from your password manager.");
    setChecking(true);
    // The nil session id does not exist, so a 404 means the key was accepted and a 401 means it was not.
    const res = await boothApi("/api/booth/session/00000000-0000-0000-0000-000000000000", key.trim());
    setChecking(false);
    if (res.status === 401) return setError("That key was not accepted. Check BOOTH_SECRET_KEY in Vercel and paste it again.");
    if (res.status === 0) return setError("No connection. Check the wifi and try again.");
    onSaved({
      key: key.trim(),
      event: event.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, ""),
      pin,
      camera,
    });
  }

  return (
    <form onSubmit={save} className="mx-auto max-w-xl space-y-5 px-8 py-12">
      <h1 className="font-display text-4xl font-semibold">Set up this booth</h1>
      <p className="text-base text-dark/60">For staff. These are saved on this device only and are never shown to guests.</p>
      <label className="block">
        <span className="text-sm font-semibold">Booth key</span>
        <input
          type="password"
          autoComplete="off"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          className="mt-1 w-full border-2 border-dark/30 px-4 py-3 text-lg outline-none focus:border-dark"
        />
      </label>
      <label className="block">
        <span className="text-sm font-semibold">Event name</span>
        <input
          value={event}
          onChange={(e) => setEvent(e.target.value)}
          placeholder="brooklyn-popup"
          className="mt-1 w-full border-2 border-dark/30 px-4 py-3 text-lg outline-none focus:border-dark"
        />
      </label>
      <label className="block">
        <span className="text-sm font-semibold">Staff PIN (4 digits, confirms payment)</span>
        <input
          inputMode="numeric"
          maxLength={4}
          autoComplete="off"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          className="mt-1 w-40 border-2 border-dark/30 px-4 py-3 text-lg tracking-widest outline-none focus:border-dark"
        />
      </label>
      <fieldset>
        <legend className="text-sm font-semibold">Camera</legend>
        <div className="mt-1 flex gap-3">
          {(["user", "environment"] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCamera(c)}
              className={`border-2 px-5 py-3 text-base font-semibold ${camera === c ? "border-dark bg-dark text-cream" : "border-dark/30"}`}
            >
              {c === "user" ? "Front camera" : "Back camera"}
            </button>
          ))}
        </div>
      </fieldset>
      {error && <p className="text-base font-medium text-red">{error}</p>}
      <div className="flex gap-3">
        <button type="submit" disabled={checking} className={btnPrimary}>
          {checking ? "Checking..." : "Save and start"}
        </button>
        {onCancel && (
          <button type="button" className={btnGhost} onClick={onCancel}>
            Cancel
          </button>
        )}
        {initial && (
          <button
            type="button"
            className={btnGhost}
            onClick={() => {
              clearSettings();
              setKey("");
              setPin("");
            }}
          >
            Forget this device
          </button>
        )}
      </div>
    </form>
  );
}

// ---- attract -----------------------------------------------------------------

function AttractScreen({ onStart, onStaff }: { onStart: () => void; onStaff: () => void }) {
  const rows = useMemo(() => {
    const shuffled = [...BOOTH_LOOKS].sort(() => Math.random() - 0.5);
    return [shuffled.slice(0, 18), shuffled.slice(18)].map((row) =>
      row.map((look) => ({ look, color: BOOTH_COLORS[Math.floor(Math.random() * BOOTH_COLORS.length)] }))
    );
  }, []);
  return (
    <div className="flex min-h-full flex-col justify-between" onClick={onStart}>
      <style>{`
        @keyframes boothSlideLeft { from { transform: translateX(0); } to { transform: translateX(-50%); } }
        @keyframes boothSlideRight { from { transform: translateX(-50%); } to { transform: translateX(0); } }
        @media (prefers-reduced-motion: reduce) { .booth-row { animation: none !important; } }
      `}</style>
      <div className="px-8 pt-14 text-center">
        <p className="text-xl font-medium text-dark/60">Qoyl hair try-on photobooth</p>
        <h1 className="mt-3 font-display text-6xl font-semibold leading-tight sm:text-7xl" style={{ textWrap: "balance" }}>
          See your next hair look, right now
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-2xl text-dark/70">
          Pick a style and a color, strike a pose, and take home a photo strip with a QR code to get the exact hair and products.
        </p>
      </div>

      <div className="my-10 space-y-4 overflow-hidden" aria-hidden="true">
        {rows.map((row, r) => (
          <div
            key={r}
            className="booth-row flex w-max gap-4"
            style={{ animation: `${r === 0 ? "boothSlideLeft" : "boothSlideRight"} 60s linear infinite` }}
          >
            {[...row, ...row].map((item, i) => (
              <div key={i} className="flex shrink-0 items-center gap-3 border-2 border-dark px-5 py-3">
                <span className="h-6 w-6 rounded-full border border-dark/20" style={{ background: item.color.hex }} />
                <span className="text-xl font-medium">{item.look.name}</span>
              </div>
            ))}
          </div>
        ))}
      </div>

      <div className="px-8 pb-10 text-center">
        <button type="button" className={`${btnPrimary} px-16 py-7 text-3xl`} onClick={onStart}>
          Tap to start
        </button>
        <p className="mt-4 text-lg text-dark/60">${PRICE_PER_PERSON} per person. Up to 4 people at once.</p>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onStaff();
          }}
          className="mt-8 text-sm text-dark/40 underline"
        >
          Staff
        </button>
      </div>
    </div>
  );
}

// ---- party -----------------------------------------------------------------

function PartyScreen({ onChoose }: { onChoose: (n: number) => void }) {
  return (
    <div>
      <Header title="How many people?" sub={`$${PRICE_PER_PERSON} each. Everyone gets their own look, photo strip and QR code.`} />
      <div className="mx-auto mt-10 grid max-w-3xl grid-cols-2 gap-6 px-8 sm:grid-cols-4">
        {[1, 2, 3, 4].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChoose(n)}
            className="flex aspect-square flex-col items-center justify-center border-2 border-dark active:bg-dark active:text-cream"
          >
            <span className="font-display text-7xl font-semibold">{n}</span>
            <span className="mt-2 text-lg">${n * PRICE_PER_PERSON}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ---- look -----------------------------------------------------------------

function LookScreen({
  person,
  total,
  onBack,
  onPick,
  onSurprise,
  onNoStyle,
}: {
  person: number;
  total: number;
  onBack: () => void;
  onPick: (look: BoothLook) => void;
  onSurprise: () => void;
  onNoStyle: () => void;
}) {
  const [vibe, setVibe] = useState<BoothVibe>(BOOTH_VIBES[0].id);
  const looks = BOOTH_LOOKS.filter((l) => l.vibe === vibe);
  return (
    <div className="pb-10">
      <Header
        onBack={onBack}
        title={total > 1 ? `Person ${person} of ${total}: pick your look` : "Pick your look"}
        sub="Choose a vibe, then a style. You will pick a color next."
      />
      <div className="mt-6 flex gap-3 overflow-x-auto px-8 pb-2">
        {BOOTH_VIBES.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => setVibe(v.id)}
            className={`shrink-0 border-2 px-5 py-3 text-lg font-semibold ${vibe === v.id ? "border-dark bg-dark text-cream" : "border-dark/30"}`}
          >
            {v.label}
          </button>
        ))}
      </div>
      <div className="mt-5 grid grid-cols-2 gap-4 px-8 lg:grid-cols-3">
        {looks.map((look) => (
          <button
            key={look.id}
            type="button"
            onClick={() => onPick(look)}
            className="border-2 border-dark p-5 text-left active:bg-dark active:text-cream"
          >
            <span className="block font-display text-2xl font-semibold leading-tight">{look.name}</span>
            <span className="mt-1 block text-base opacity-70">{look.note}</span>
          </button>
        ))}
      </div>
      <div className="mt-8 flex flex-wrap gap-4 px-8">
        <button type="button" className={btnGhost} onClick={onSurprise}>
          Surprise me
        </button>
        <button type="button" className={btnGhost} onClick={onNoStyle}>
          I do not want a style
        </button>
      </div>
    </div>
  );
}

// ---- color -----------------------------------------------------------------

const LENGTH_Y: Record<BoothLook["length"], number> = { shoulder: 175, bra_strap: 205, waist: 238, hip: 256 };

function ModelPreview({ hex, length }: { hex: string; length: BoothLook["length"] }) {
  const y = LENGTH_Y[length];
  return (
    <svg viewBox="0 0 200 270" className="mx-auto w-full max-w-xs" role="img" aria-label="Hair color preview">
      <path d={`M38 118 C38 36 162 36 162 118 L168 ${y} L32 ${y} Z`} fill={hex} />
      <path d="M20 270 C24 218 62 205 100 205 C138 205 176 218 180 270 Z" fill="#2a2a2a" />
      <rect x="86" y="170" width="28" height="40" fill="#cfcfcf" />
      <ellipse cx="100" cy="122" rx="42" ry="52" fill="#d9d9d9" />
      <path d="M56 110 C58 58 142 58 144 110 C128 82 72 82 56 110 Z" fill={hex} />
    </svg>
  );
}

function ColorScreen({
  person,
  total,
  look,
  onBack,
  onDone,
}: {
  person: number;
  total: number;
  look: BoothLook;
  onBack: () => void;
  onDone: (color: BoothColor | null) => void;
}) {
  const [color, setColor] = useState<BoothColor | null | undefined>(undefined);
  const hex = color === undefined || color === null ? "#3a3a3a" : color.hex;
  return (
    <div className="pb-10">
      <Header
        onBack={onBack}
        title={total > 1 ? `Person ${person} of ${total}: pick a color` : "Pick a color"}
        sub={look.name}
      />
      <div className="mt-6 grid gap-8 px-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div>
          <ModelPreview hex={hex} length={look.length} />
          <p className="mt-2 text-center text-lg font-medium">
            {color === undefined ? "Tap a color" : color === null ? "Keep my color" : color.label}
          </p>
        </div>
        <div>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            {BOOTH_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setColor(c)}
                aria-pressed={color?.id === c.id}
                className={`flex flex-col items-center gap-2 border-2 p-3 ${color?.id === c.id ? "border-dark" : "border-transparent"}`}
              >
                <span className="h-14 w-14 rounded-full border border-dark/20" style={{ background: c.hex }} />
                <span className="text-sm font-medium leading-tight">{c.label}</span>
              </button>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setColor(null)}
              className={`border-2 px-5 py-3 text-lg font-semibold ${color === null ? "border-dark bg-dark text-cream" : "border-dark/30"}`}
            >
              Keep my color
            </button>
            <button type="button" className="border-2 border-dark/30 px-5 py-3 text-lg font-semibold" onClick={() => setColor(sample(BOOTH_COLORS))}>
              Surprise me
            </button>
          </div>
          <button type="button" disabled={color === undefined} onClick={() => onDone(color ?? null)} className={`${btnPrimary} mt-8 w-full`}>
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- pay -----------------------------------------------------------------

function PayScreen({
  picks,
  busy,
  onBack,
  onStaffPaid,
  onStaffComp,
}: {
  picks: Pick[];
  busy: boolean;
  onBack: () => void;
  onStaffPaid: () => void;
  onStaffComp: () => void;
}) {
  const total = picks.length * PRICE_PER_PERSON;
  return (
    <div className="pb-10">
      <Header onBack={onBack} title="Your order" sub="Take payment with the card reader, then a team member confirms it here." />
      <div className="mx-auto mt-8 max-w-2xl space-y-3 px-8">
        {picks.map((p, i) => (
          <div key={i} className="flex items-center justify-between border-2 border-dark px-5 py-4">
            <div>
              <p className="text-lg font-semibold">Person {i + 1}</p>
              <p className="text-base text-dark/70">
                {p.noStyle ? "Photo strip only" : p.color ? `${p.look?.name} in ${p.color.label}` : `${p.look?.name}, your own color`}
              </p>
            </div>
            <p className="text-lg font-semibold">${PRICE_PER_PERSON}</p>
          </div>
        ))}
        <div className="flex items-center justify-between px-5 py-3 text-2xl font-semibold">
          <span>Total</span>
          <span>${total}</span>
        </div>
        <button type="button" disabled={busy} onClick={onStaffPaid} className={`${btnPrimary} w-full`}>
          {busy ? "One moment..." : "Team member: payment received"}
        </button>
        <button type="button" disabled={busy} onClick={onStaffComp} className="w-full text-base text-dark/50 underline">
          Team member: free session
        </button>
      </div>
    </div>
  );
}

// ---- pose -----------------------------------------------------------------

const SHOT_COUNT = 4;

function PoseScreen({ facing, picks, onDone }: { facing: "user" | "environment"; picks: Pick[]; onDone: (photos: string[]) => void }) {
  const cam = useCamera(facing);
  const [phase, setPhase] = useState<"ready" | "shooting" | "finishing">("ready");
  const [count, setCount] = useState<number | null>(null);
  const [taken, setTaken] = useState<string[]>([]);
  const [flash, setFlash] = useState(false);
  const running = useRef(false);

  async function sequence() {
    if (running.current) return;
    running.current = true;
    setPhase("shooting");
    const photos: string[] = [];
    for (let shot = 0; shot < SHOT_COUNT; shot++) {
      for (let n = 3; n >= 1; n--) {
        setCount(n);
        await new Promise((r) => setTimeout(r, 1000));
      }
      setCount(null);
      const frame = cam.capture();
      if (!frame) {
        running.current = false;
        setPhase("ready");
        setTaken([]);
        return;
      }
      photos.push(frame);
      setTaken([...photos]);
      setFlash(true);
      setTimeout(() => setFlash(false), 180);
      await new Promise((r) => setTimeout(r, 900));
    }
    setPhase("finishing");
    onDone(photos);
  }

  const n = picks.length;
  return (
    <div className="relative flex h-full min-h-screen flex-col bg-dark text-cream">
      <div className="relative flex-1 overflow-hidden">
        <video
          ref={cam.videoRef}
          playsInline
          muted
          className="absolute inset-0 h-full w-full object-cover"
          style={{ transform: cam.mirrored ? "scaleX(-1)" : undefined }}
        />
        {n > 1 &&
          picks.map((p, i) => (
            <div key={i} className="pointer-events-none absolute bottom-0 top-0 border-l-2 border-dashed border-white/50 first:border-l-0" style={{ left: `${(i / n) * 100}%`, width: `${100 / n}%` }}>
              <span className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-dark/70 px-3 py-1 text-base font-semibold">Person {i + 1}</span>
            </div>
          ))}
        {count !== null && (
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="font-display text-[14rem] font-semibold leading-none text-white drop-shadow-lg">{count}</span>
          </div>
        )}
        {flash && <div className="absolute inset-0 bg-white" />}
        {cam.state === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-dark/90 p-10 text-center">
            <p className="max-w-lg text-xl">{cam.error}</p>
            <button type="button" className={`${btnPrimary} bg-cream text-dark`} onClick={cam.start}>
              Try again
            </button>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-4 px-8 py-5">
        <p className="text-xl font-medium">
          {phase === "ready"
            ? n > 1
              ? "Stand in your spot, in order from left to right."
              : "Fit your face and hair in the frame."
            : phase === "shooting"
              ? `Photo ${Math.min(taken.length + 1, SHOT_COUNT)} of ${SHOT_COUNT}. Strike a pose!`
              : "Great!"}
        </p>
        {phase === "ready" && (
          <button type="button" disabled={cam.state !== "ready"} onClick={sequence} className={`${btnPrimary} bg-cream text-dark`}>
            Start the countdown
          </button>
        )}
        {phase !== "ready" && (
          <div className="flex gap-2">
            {Array.from({ length: SHOT_COUNT }, (_, i) => (
              <span key={i} className={`h-4 w-4 rounded-full ${i < taken.length ? "bg-cream" : "bg-cream/30"}`} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ---- making -----------------------------------------------------------------

const STATUS_TEXT: Record<Status, string> = {
  queued: "Waiting",
  uploading: "Getting your photo ready",
  working: "Styling your hair",
  done: "Ready",
  needs_solo: "Needs a new photo",
  failed: "Needs another try",
};

function MakingScreen({ picks, results }: { picks: Pick[]; results: Result[] }) {
  return (
    <div className="mx-auto max-w-2xl px-8 py-14 text-center">
      <style>{`@keyframes boothPulse { 0%,100% { opacity: .35; } 50% { opacity: 1; } }`}</style>
      <h1 className="font-display text-5xl font-semibold">Making your looks</h1>
      <p className="mt-3 text-xl text-dark/60">This takes about 30 seconds. Your photo strip prints next.</p>
      <div className="mt-10 space-y-3 text-left">
        {picks.map((p, i) => {
          const r = results[i];
          const working = r && (r.status === "uploading" || r.status === "working" || r.status === "queued");
          return (
            <div key={i} className="flex items-center justify-between border-2 border-dark px-5 py-4">
              <div>
                <p className="text-lg font-semibold">Person {i + 1}</p>
                <p className="text-base text-dark/70">{p.noStyle ? "Photo strip only" : p.look?.name}</p>
              </div>
              <p className="text-lg font-medium" style={working ? { animation: "boothPulse 1.4s ease-in-out infinite" } : undefined}>
                {p.noStyle ? "Ready" : STATUS_TEXT[r?.status ?? "queued"]}
              </p>
            </div>
          );
        })}
      </div>
      <p className="mt-8 text-base text-dark/50">Photos are deleted from our system after 24 hours.</p>
    </div>
  );
}

// ---- solo retake -------------------------------------------------------------

function SoloScreen({
  facing,
  person,
  onCapture,
  onSkip,
}: {
  facing: "user" | "environment";
  person: number;
  onCapture: (photo: string) => Promise<void>;
  onSkip: () => void;
}) {
  const cam = useCamera(facing);
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  async function shoot() {
    setBusy(true);
    for (let n = 3; n >= 1; n--) {
      setCount(n);
      await new Promise((r) => setTimeout(r, 1000));
    }
    setCount(null);
    const frame = cam.capture();
    if (!frame) return setBusy(false);
    // Center portrait cut, so the face and hair fill the photo.
    const photo = await cropPerson(frame, 0, 1);
    await onCapture(photo);
  }

  return (
    <div className="relative flex min-h-screen flex-col bg-dark text-cream">
      <div className="relative flex-1 overflow-hidden">
        <video
          ref={cam.videoRef}
          playsInline
          muted
          className="absolute inset-0 h-full w-full object-cover"
          style={{ transform: cam.mirrored ? "scaleX(-1)" : undefined }}
        />
        {count !== null && (
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="font-display text-[14rem] font-semibold leading-none text-white drop-shadow-lg">{count}</span>
          </div>
        )}
        {cam.state === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-dark/90 p-10 text-center">
            <p className="max-w-lg text-xl">{cam.error}</p>
            <button type="button" className={`${btnPrimary} bg-cream text-dark`} onClick={cam.start}>
              Try again
            </button>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4 px-8 py-5">
        <p className="max-w-xl text-xl font-medium">
          Person {person}, one more photo just for you. Step in alone, face the camera and keep your hair visible.
        </p>
        <div className="flex gap-3">
          <button type="button" className="border-2 border-cream px-6 py-4 text-lg font-semibold" onClick={onSkip} disabled={busy}>
            Skip
          </button>
          <button type="button" disabled={busy || cam.state !== "ready"} onClick={shoot} className={`${btnPrimary} bg-cream text-dark`}>
            {busy ? "Styling..." : "Take my photo"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- reveal -----------------------------------------------------------------

function RevealScreen({
  picks,
  results,
  sheets,
  onRetry,
  onPrint,
  onDone,
}: {
  picks: Pick[];
  results: Result[];
  sheets: SheetData[];
  onRetry: (i: number) => Promise<void>;
  onPrint: () => void;
  onDone: () => void;
}) {
  const [retrying, setRetrying] = useState<number | null>(null);
  const working = results.some((r) => r.status === "uploading" || r.status === "working");
  return (
    <div className="pb-10">
      <Header title="Your looks are ready" sub="Scan your QR code with your phone to get the hair and products. Your strips print below." />
      <div className="mt-8 grid gap-6 px-8 md:grid-cols-2">
        {sheets.map((s, i) => {
          const p = picks[i];
          const r = results[i];
          const failed = !p.noStyle && r?.status !== "done";
          return (
            <div key={s.code} className="border-2 border-dark p-5">
              <p className="text-xl font-semibold">Person {i + 1}</p>
              <p className="text-base text-dark/70">{s.noStyle ? "Photo strip" : s.lookLine}</p>
              <div className="mt-4 flex gap-4">
                {!p.noStyle && (
                  <div className="flex flex-1 gap-3">
                    {r?.face && <img src={r.face} alt="Before" className="h-48 w-1/2 object-cover" />}
                    {r?.tryonUrl ? (
                      <img src={r.tryonUrl} alt="Your look" className="h-48 w-1/2 object-cover" />
                    ) : (
                      <div className="flex h-48 w-1/2 items-center justify-center bg-warm p-3 text-center text-sm text-dark/60">
                        {failed ? "We could not make this one." : "Making it..."}
                      </div>
                    )}
                  </div>
                )}
                <div className="w-36 shrink-0">
                  {s.qr && <img src={s.qr} alt={`QR code for person ${i + 1}`} className="w-full" />}
                  <p className="mt-1 text-center text-xs tracking-widest text-dark/60">{s.code}</p>
                </div>
              </div>
              {failed && (
                <button
                  type="button"
                  disabled={retrying !== null || working}
                  className={`${btnGhost} mt-4 w-full`}
                  onClick={async () => {
                    setRetrying(i);
                    await onRetry(i);
                    setRetrying(null);
                  }}
                >
                  {retrying === i ? "Trying again..." : "Try again"}
                </button>
              )}
              {failed && <p className="mt-2 text-sm text-dark/60">You can still print your strip and scan your QR to see the hair and products.</p>}
            </div>
          );
        })}
      </div>

      <div className="mt-8 px-8">
        <p className="text-lg font-semibold">Print preview</p>
        <p className="text-sm text-dark/60">Each sheet is 4 x 6 inches. Cut it down the middle for two strips.</p>
        <div className="mt-3 flex flex-wrap gap-5">
          {sheets.map((s) => (
            <div key={s.code} style={{ width: 4 * 96 * 0.55, height: 6 * 96 * 0.55 }} className="overflow-hidden border border-dark/20">
              <div style={{ transform: "scale(0.55)", transformOrigin: "top left" }}>
                <BoothSheet data={s} />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-8 flex flex-wrap gap-4 px-8">
        <button type="button" className={btnPrimary} onClick={onPrint} disabled={working || retrying !== null}>
          Print my strips
        </button>
        <button type="button" className={btnGhost} onClick={onDone}>
          All done
        </button>
      </div>
      <p className="mt-4 px-8 text-sm text-dark/50">Photos are deleted from our system after 24 hours. The QR code keeps your look and cart.</p>
    </div>
  );
}

// ---- pin -----------------------------------------------------------------

function PinModal({ pin, title, onOk, onCancel }: { pin: string; title: string; onOk: () => void; onCancel: () => void }) {
  const [value, setValue] = useState("");
  const [wrong, setWrong] = useState(false);

  function press(d: string) {
    setWrong(false);
    const next = (value + d).slice(0, 4);
    setValue(next);
    if (next.length === 4) {
      if (next === pin) onOk();
      else {
        setWrong(true);
        setTimeout(() => setValue(""), 400);
      }
    }
  }

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-dark/60 p-6">
      <div className="w-full max-w-sm bg-cream p-8 text-center">
        <p className="text-xl font-semibold">{title}</p>
        <p className="mt-1 text-base text-dark/60">Enter the staff PIN</p>
        <div className="mt-4 flex justify-center gap-3" aria-label={`${value.length} of 4 digits entered`}>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={`h-4 w-4 rounded-full border-2 border-dark ${value.length > i ? "bg-dark" : ""}`} />
          ))}
        </div>
        <p className="mt-2 h-5 text-sm text-red">{wrong ? "That PIN is not right." : ""}</p>
        <div className="mt-2 grid grid-cols-3 gap-3">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
            <button key={d} type="button" onClick={() => press(d)} className="border-2 border-dark py-4 text-2xl font-semibold active:bg-dark active:text-cream">
              {d}
            </button>
          ))}
          <button type="button" onClick={onCancel} className="py-4 text-base font-semibold underline">
            Cancel
          </button>
          <button type="button" onClick={() => press("0")} className="border-2 border-dark py-4 text-2xl font-semibold active:bg-dark active:text-cream">
            0
          </button>
          <button type="button" onClick={() => setValue((v) => v.slice(0, -1))} className="py-4 text-base font-semibold underline">
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
