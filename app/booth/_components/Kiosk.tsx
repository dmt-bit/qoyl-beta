"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import QRCode from "qrcode";
import consentCopy from "@/content/booth/consent.v0-DRAFT.json";
import type { BoothPublicConfig } from "@/lib/booth/config";
import { initialState, reducer, canUseCamera } from "@/lib/booth/machine";
import type { BoothStyle, ConsentInput, CurlType, Intake, Porosity, StyleGoal } from "@/lib/booth/types";
import { isValidEmail, normalizeEmail } from "@/lib/booth/validate";
import {
  BoothApiError,
  boothPost,
  browserPrinter,
  composeStrip,
  copy,
  fmt,
  maskEmail,
  price,
  wipeAndReload,
} from "@/lib/booth/client";
import Keyboard from "./Keyboard";
import Camera from "./Camera";
import StaffPanel from "./StaffPanel";

// ── Shared bits ──────────────────────────────────────────────────────────────

const primary =
  "rounded-full bg-cream text-dark px-12 py-5 text-2xl font-semibold disabled:opacity-30 active:scale-[0.98] transition";
const secondary = "rounded-full border-2 border-cream/60 px-10 py-5 text-2xl active:bg-cream/10";

function Screen({ title, sub, children }: { title?: string; sub?: string; children: React.ReactNode }) {
  return (
    <main className="min-h-[100dvh] flex flex-col items-center justify-center gap-8 px-8 pt-24 pb-16 text-center">
      {title && <h1 className="font-display text-5xl font-semibold max-w-4xl leading-tight">{title}</h1>}
      {sub && <p className="text-2xl text-cream/75 max-w-3xl">{sub}</p>}
      {children}
    </main>
  );
}

function CurlGlyph({ type }: { type: string }) {
  // Simple line drawing from straight (1) to coily (4); more turns for higher letters.
  const family = Number(type[0]) || 0;
  const sub = { a: 0, b: 1, c: 2 }[type[1] as "a" | "b" | "c"] ?? 0;
  const amp = [0, 0, 8, 14, 18][family];
  const freq = [0, 0, 1.5, 3, 5][family] + sub * (family >= 2 ? 0.8 : 0);
  const pts: string[] = [];
  for (let y = 0; y <= 100; y += 2) {
    const x = 30 + amp * Math.sin((y / 100) * freq * Math.PI * 2);
    pts.push(`${x.toFixed(1)},${y}`);
  }
  return (
    <svg viewBox="0 0 60 100" className="h-24 w-14" aria-hidden>
      <polyline points={pts.join(" ")} fill="none" stroke="currentColor" strokeWidth={family === 4 ? 3.2 : 3} strokeLinecap="round" />
    </svg>
  );
}

const CURLS: CurlType[] = ["1a", "1b", "1c", "2a", "2b", "2c", "3a", "3b", "3c", "4a", "4b", "4c"];
const POROSITY: { v: Porosity; label: string; hint: string }[] = [
  { v: "low", label: "Low", hint: "Water beads up and takes a while to soak in" },
  { v: "medium", label: "Medium", hint: "Soaks in and holds moisture pretty well" },
  { v: "high", label: "High", hint: "Soaks in fast and dries fast" },
  { v: "not sure", label: "Not sure", hint: "No problem. We'll work it out" },
];
const GOALS: { v: StyleGoal; label: string }[] = [
  { v: "definition", label: "Defined curls" },
  { v: "length", label: "Keep my length" },
  { v: "volume", label: "More volume" },
  { v: "protective", label: "Protective style" },
  { v: "sleek", label: "Sleek and smooth" },
  { v: "something_new", label: "Something new" },
];

function Card({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`normal-case rounded-3xl border-2 p-5 flex flex-col items-center justify-center gap-2 transition ${
        selected ? "bg-cream text-dark border-cream" : "border-cream/25 active:bg-cream/10"
      }`}
    >
      {children}
    </button>
  );
}

function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="normal-case flex items-start gap-5 text-left w-full rounded-2xl border-2 border-cream/20 p-5 active:bg-cream/10"
    >
      <span className={`mt-1 h-9 w-9 shrink-0 rounded-lg border-2 flex items-center justify-center text-2xl ${checked ? "bg-cream text-dark border-cream" : "border-cream/60"}`}>
        {checked ? "✓" : ""}
      </span>
      <span className="text-2xl leading-snug">{label}</span>
    </button>
  );
}

// ── Kiosk ────────────────────────────────────────────────────────────────────

export default function Kiosk() {
  const [cfg, setCfg] = useState<BoothPublicConfig | null>(null);
  const [paired, setPaired] = useState<boolean | null>(null);
  const [devStore, setDevStore] = useState(false);
  const [state, dispatch] = useReducer(reducer, initialState);
  const [staffOpen, setStaffOpen] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const resetting = useRef(false);

  useEffect(() => {
    fetch("/api/booth/config", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        setCfg(d.config);
        setPaired(d.paired);
        setDevStore(!!d.devStore);
      })
      .catch(() => setPaired(false));
  }, []);

  const reset = useCallback(() => {
    if (resetting.current) return;
    resetting.current = true;
    const sessionId = state.sessionId;
    const done = () => wipeAndReload([streamRef.current]);
    if (sessionId) boothPost("reset", { sessionId }).catch(() => {}).finally(done);
    else done();
  }, [state.sessionId]);

  // Inactivity wipe (brief §3). Paused while the strip is being made.
  useEffect(() => {
    if (!cfg || state.step === "attract" || state.step === "compose" || staffOpen) return;
    let t = setTimeout(reset, cfg.inactivitySeconds * 1000);
    const bump = () => {
      clearTimeout(t);
      t = setTimeout(reset, cfg.inactivitySeconds * 1000);
    };
    window.addEventListener("pointerdown", bump);
    window.addEventListener("keydown", bump);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pointerdown", bump);
      window.removeEventListener("keydown", bump);
    };
  }, [cfg, state.step, staffOpen, reset]);

  if (!cfg || paired === null) return <Screen title="" sub="Loading…">{null}</Screen>;
  if (!paired) return <PairScreen onPaired={() => setPaired(true)} />;

  const showStartOver = !["attract", "declined", "blocked"].includes(state.step);

  return (
    <div className={cfg.orientation === "landscape" ? "landscape" : "portrait"}>
      {/* Hidden staff corner: long-press top-left. */}
      <StaffCorner onOpen={() => setStaffOpen(true)} />
      {devStore && (
        <div className="fixed bottom-2 left-1/2 -translate-x-1/2 text-xs text-cream/40 z-40">
          dev store · nothing is saved
        </div>
      )}
      {showStartOver && (
        <button onClick={reset} className="fixed top-6 right-6 z-30 rounded-full border-2 border-cream/50 px-6 py-3 text-xl">
          {copy.common.startOver}
        </button>
      )}
      {staffOpen && (
        <StaffPanel
          config={cfg}
          currentSessionId={state.sessionId}
          onClose={() => setStaffOpen(false)}
          onNextGuest={reset}
        />
      )}

      {state.step === "attract" && <Attract cfg={cfg} onStart={() => dispatch({ type: "START" })} />}

      {state.step === "email" && (
        <EmailStep
          email={state.email}
          confirming={state.emailConfirming}
          onEnter={(email) => dispatch({ type: "EMAIL_ENTERED", email })}
          onEdit={() => dispatch({ type: "EMAIL_EDIT" })}
          onConfirm={() => dispatch({ type: "EMAIL_CONFIRMED" })}
        />
      )}

      {state.step === "consent" && (
        <ConsentStep
          cfg={cfg}
          email={state.email}
          onGiven={(consent, sessionId) => dispatch({ type: "CONSENT_GIVEN", consent, sessionId })}
          onDecline={() => dispatch({ type: "CONSENT_DECLINED" })}
          onUnder13={() => dispatch({ type: "UNDER_13" })}
        />
      )}

      {state.step === "intake" && state.sessionId && (
        <IntakeStep sessionId={state.sessionId} onDone={(intake) => dispatch({ type: "INTAKE_DONE", intake })} />
      )}

      {state.step === "style" && state.sessionId && state.intake && (
        <StyleStep
          sessionId={state.sessionId}
          curl={state.intake.curlType}
          onChosen={(style) => dispatch({ type: "STYLE_CHOSEN", style, mode: cfg.mode })}
        />
      )}

      {state.step === "pay" && state.sessionId && (
        <PayStep
          cfg={cfg}
          sessionId={state.sessionId}
          failed={state.payError}
          onOk={() => dispatch({ type: "PAYMENT_OK" })}
          onFail={() => dispatch({ type: "PAYMENT_FAILED" })}
          onBack={() => dispatch({ type: "BACK" })}
        />
      )}

      {(state.step === "capture" || state.step === "compose" || state.step === "output") &&
        state.sessionId &&
        state.style && (
          <ShootAndFinish
            cfg={cfg}
            state={state}
            cameraAllowed={canUseCamera(state)}
            onStream={(s) => (streamRef.current = s)}
            dispatch={dispatch}
            onDone={reset}
          />
        )}

      {state.step === "declined" && <AutoExit text={copy.consent.declined} onExit={reset} />}
      {state.step === "blocked" && <AutoExit text={copy.consent.under13Block} onExit={reset} />}
    </div>
  );
}

// ── Screens ──────────────────────────────────────────────────────────────────

function Attract({ cfg, onStart }: { cfg: BoothPublicConfig; onStart: () => void }) {
  return (
    <button type="button" onClick={onStart} className="normal-case w-full min-h-[100dvh] flex flex-col items-center justify-center gap-10 px-10 text-center">
      <span className="font-display text-8xl font-bold tracking-tight">qoyl</span>
      <span className="font-display text-5xl font-semibold max-w-4xl leading-tight">{copy.attract.headline}</span>
      <span className="text-2xl text-cream/80 max-w-3xl">{copy.attract.body}</span>
      <span className="text-xl text-cream/60">{copy.attract.tagline}</span>
      <span className="lowercase mt-6 rounded-full bg-cream text-dark px-16 py-7 text-4xl font-semibold animate-pulse">
        {copy.attract.cta}
      </span>
      <span className="text-2xl">
        {cfg.mode === "PAID" ? fmt(copy.attract.pricePaid, { price: price(cfg.priceCents) }) : copy.attract.priceFree}
      </span>
    </button>
  );
}

function PairScreen({ onPaired }: { onPaired: () => void }) {
  const [pin, setPin] = useState("");
  const [name, setName] = useState("booth-1");
  const [err, setErr] = useState(false);
  return (
    <Screen title="Set up this booth" sub="Staff: enter the booth PIN to pair this device.">
      <div className="text-4xl tracking-[0.5em] font-mono h-12">{"•".repeat(pin.length)}</div>
      <Keyboard layout="pin" value={pin} onChange={setPin} maxLength={12} />
      <label className="text-xl text-cream/70">
        Booth name{" "}
        <select value={name} onChange={(e) => setName(e.target.value)} className="bg-dark border border-cream/40 rounded-lg px-3 py-2 ml-2">
          {["booth-1", "booth-2", "booth-3", "booth-mobile"].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      {err && <p className="text-xl text-red-400">That PIN didn&apos;t work.</p>}
      <button
        className={primary}
        disabled={pin.length < 4}
        onClick={async () => {
          const r = await fetch("/api/booth/kiosk", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ pin, kioskName: name }),
          });
          if (r.ok) onPaired();
          else {
            setErr(true);
            setPin("");
          }
        }}
      >
        Pair booth
      </button>
    </Screen>
  );
}

function EmailStep({
  email,
  confirming,
  onEnter,
  onEdit,
  onConfirm,
}: {
  email: string;
  confirming: boolean;
  onEnter: (e: string) => void;
  onEdit: () => void;
  onConfirm: () => void;
}) {
  const [value, setValue] = useState(email);
  const [invalid, setInvalid] = useState(false);
  if (confirming) {
    return (
      <Screen title={copy.email.confirmTitle}>
        <p className="text-4xl font-mono break-all max-w-4xl">{email}</p>
        <div className="flex gap-4">
          <button className={secondary} onClick={onEdit}>{copy.email.confirmEdit}</button>
          <button className={primary} onClick={onConfirm}>{copy.email.confirmYes}</button>
        </div>
      </Screen>
    );
  }
  return (
    <Screen title={copy.email.title} sub={copy.email.body}>
      <input
        readOnly
        inputMode="none"
        aria-label="Email"
        value={value}
        placeholder="you@email.com"
        className="w-full max-w-3xl bg-transparent border-b-4 border-cream/60 text-4xl font-mono text-center py-3 placeholder:text-cream/25 outline-none"
      />
      {invalid && <p className="text-xl text-amber">{copy.email.invalid}</p>}
      <Keyboard
        layout="email"
        value={value}
        onChange={(v) => {
          setInvalid(false);
          setValue(v);
        }}
      />
      <button
        className={primary}
        disabled={!value}
        onClick={() => {
          if (!isValidEmail(value)) return setInvalid(true);
          onEnter(normalizeEmail(value));
        }}
      >
        Continue
      </button>
    </Screen>
  );
}

function ConsentStep({
  cfg,
  email,
  onGiven,
  onDecline,
  onUnder13,
}: {
  cfg: BoothPublicConfig;
  email: string;
  onGiven: (c: ConsentInput, sessionId: string) => void;
  onDecline: () => void;
  onUnder13: () => void;
}) {
  const [age, setAge] = useState<"unknown" | "adult" | "minor" | "ask13">("unknown");
  const [boxes, setBoxes] = useState({ a1: false, a2: false, b: false, c: false });
  const [guardianName, setGuardianName] = useState("");
  const [guardianRel, setGuardianRel] = useState("");
  const [guardianOk, setGuardianOk] = useState(false);
  const [typing, setTyping] = useState<null | "name" | "rel">(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const keyRef = useRef(crypto.randomUUID());

  if (age === "unknown") {
    return (
      <Screen title={copy.consent.agePrompt}>
        <div className="flex gap-6">
          <button className={secondary} onClick={() => setAge("ask13")}>{copy.consent.ageYes}</button>
          <button className={primary} onClick={() => setAge("adult")}>{copy.consent.ageNo}</button>
        </div>
      </Screen>
    );
  }
  if (age === "ask13") {
    return (
      <Screen title={copy.consent.under13Prompt}>
        <div className="flex gap-6">
          <button className={secondary} onClick={onUnder13}>{copy.consent.ageYes}</button>
          <button className={primary} onClick={() => setAge("minor")}>{copy.consent.ageNo}</button>
        </div>
      </Screen>
    );
  }

  const minor = age === "minor";
  const host = cfg.hostName;
  const label = (k: "a1" | "a2" | "c") =>
    (minor ? consentCopy.minorBoxes[k] : consentCopy.boxes[k].label).replace("{host}", host);

  if (typing) {
    const v = typing === "name" ? guardianName : guardianRel;
    const set = typing === "name" ? setGuardianName : setGuardianRel;
    return (
      <Screen title={typing === "name" ? copy.consent.guardianName : copy.consent.guardianRelationship}>
        <input readOnly inputMode="none" value={v} aria-label={typing} className="w-full max-w-3xl bg-transparent border-b-4 border-cream/60 text-4xl text-center py-3 outline-none" />
        <Keyboard layout="text" value={v} onChange={set} maxLength={typing === "name" ? 120 : 60} />
        <button className={primary} onClick={() => setTyping(null)}>Done</button>
      </Screen>
    );
  }

  const guardianDone = !minor || (guardianName.trim().length >= 2 && guardianRel.trim().length >= 2 && guardianOk);
  const canGo = boxes.a1 && guardianDone && !busy;

  return (
    <main className="min-h-[100dvh] flex flex-col items-center gap-6 px-8 pt-24 pb-12">
      <h1 className="font-display text-5xl font-semibold text-center">
        {minor ? copy.consent.guardianTitle : copy.consent.title}
      </h1>
      <div className="w-full max-w-3xl space-y-4">
        {minor && (
          <div className="space-y-3 rounded-3xl bg-cream/5 p-5">
            <button className="normal-case w-full text-left rounded-2xl border-2 border-cream/30 p-5 text-2xl" onClick={() => setTyping("name")}>
              {copy.consent.guardianName}: <strong>{guardianName || "tap to type"}</strong>
            </button>
            <button className="normal-case w-full text-left rounded-2xl border-2 border-cream/30 p-5 text-2xl" onClick={() => setTyping("rel")}>
              {copy.consent.guardianRelationship}: <strong>{guardianRel || "tap to type"}</strong>
            </button>
            <Check checked={guardianOk} onChange={setGuardianOk} label={copy.consent.guardianConfirm} />
          </div>
        )}
        <Check checked={boxes.a1} onChange={(v) => setBoxes({ ...boxes, a1: v })} label={`${label("a1")} (required)`} />
        {cfg.photoToStyleMatch && (
          <Check checked={boxes.a2} onChange={(v) => setBoxes({ ...boxes, a2: v })} label={label("a2")} />
        )}
        {/* No social-post option for minors. */}
        {!minor && (
          <Check checked={boxes.b} onChange={(v) => setBoxes({ ...boxes, b: v })} label={consentCopy.boxes.b.label} />
        )}
        {host && <Check checked={boxes.c} onChange={(v) => setBoxes({ ...boxes, c: v })} label={label("c")} />}
        {cfg.liveTryOn && <p className="text-lg text-cream/60">{consentCopy.vendorNote}</p>}
        <p className="text-lg text-cream/60">{consentCopy.footer}</p>
        <p className="text-sm text-cream/40">{consentCopy.version}</p>
      </div>
      {err && <p className="text-xl text-amber">Something went wrong. Try again.</p>}
      <div className="flex gap-4">
        <button className={secondary} onClick={onDecline}>{copy.consent.decline}</button>
        <button
          className={primary}
          disabled={!canGo}
          onClick={async () => {
            setBusy(true);
            setErr(false);
            const consent: ConsentInput = {
              ...boxes,
              b: minor ? false : boxes.b,
              isMinor: minor,
              ...(minor ? { guardianName, guardianRelationship: guardianRel, guardianConfirmed: guardianOk } : {}),
            };
            try {
              const r = await boothPost<{ sessionId: string }>("session", { email, consent }, keyRef.current);
              onGiven(consent, r.sessionId);
            } catch {
              setErr(true);
              setBusy(false);
            }
          }}
        >
          {copy.consent.continue}
        </button>
      </div>
    </main>
  );
}

function IntakeStep({ sessionId, onDone }: { sessionId: string; onDone: (i: Intake) => void }) {
  const [page, setPage] = useState(0);
  const [curl, setCurl] = useState<CurlType | null>(null);
  const [porosity, setPorosity] = useState<Porosity | null>(null);
  const [goal, setGoal] = useState<StyleGoal | null>(null);
  const [busy, setBusy] = useState(false);
  const keyRef = useRef(crypto.randomUUID());

  const finish = async (g: StyleGoal) => {
    if (!curl || !porosity) return;
    setGoal(g);
    setBusy(true);
    const intake = { curlType: curl, porosity, goal: g };
    try {
      await boothPost("intake", { sessionId, intake }, keyRef.current);
      onDone(intake);
    } catch {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-[100dvh] flex flex-col items-center gap-8 px-8 pt-24 pb-12">
      <p className="text-xl text-cream/60">{copy.intake.title} · {page + 1} of 3</p>
      {page === 0 && (
        <>
          <h1 className="font-display text-5xl font-semibold">{copy.intake.hairType}</h1>
          <div className="grid grid-cols-4 gap-4 w-full max-w-4xl">
            {CURLS.map((c) => (
              <Card key={c} selected={curl === c} onClick={() => { setCurl(c); setPage(1); }}>
                <CurlGlyph type={c} />
                <span className="text-2xl font-mono">{c.toUpperCase()}</span>
              </Card>
            ))}
          </div>
          <button className={secondary} onClick={() => { setCurl("not_sure"); setPage(1); }}>Not sure</button>
        </>
      )}
      {page === 1 && (
        <>
          <h1 className="font-display text-5xl font-semibold">{copy.intake.porosity}</h1>
          <div className="grid grid-cols-2 gap-4 w-full max-w-4xl">
            {POROSITY.map((p) => (
              <Card key={p.v} selected={porosity === p.v} onClick={() => { setPorosity(p.v); setPage(2); }}>
                <span className="text-3xl font-semibold">{p.label}</span>
                <span className="text-lg opacity-70">{p.hint}</span>
              </Card>
            ))}
          </div>
          <button className={secondary} onClick={() => setPage(0)}>{copy.common.back}</button>
        </>
      )}
      {page === 2 && (
        <>
          <h1 className="font-display text-5xl font-semibold">{copy.intake.goal}</h1>
          <div className="grid grid-cols-2 gap-4 w-full max-w-4xl">
            {GOALS.map((g) => (
              <Card key={g.v} selected={goal === g.v} onClick={() => !busy && finish(g.v)}>
                <span className="text-3xl font-semibold py-4">{g.label}</span>
              </Card>
            ))}
          </div>
          <button className={secondary} onClick={() => setPage(1)}>{copy.common.back}</button>
        </>
      )}
    </main>
  );
}

function StyleStep({ sessionId, curl, onChosen }: { sessionId: string; curl: string; onChosen: (s: BoothStyle) => void }) {
  const [styles, setStyles] = useState<BoothStyle[] | null>(null);
  const [picked, setPicked] = useState<BoothStyle | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch(`/api/booth/styles?curl=${encodeURIComponent(curl)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setStyles(d.styles ?? []))
      .catch(() => setStyles([]));
  }, [curl]);
  return (
    <main className="min-h-[100dvh] flex flex-col items-center gap-6 px-8 pt-24 pb-12">
      <h1 className="font-display text-5xl font-semibold text-center">{copy.style.title}</h1>
      <p className="text-2xl text-cream/75">{copy.style.body}</p>
      {!styles && <p className="text-2xl">Loading looks…</p>}
      <div className="grid grid-cols-3 gap-4 w-full max-w-5xl">
        {styles?.map((s) => (
          <button
            key={s.id}
            onClick={() => setPicked(s)}
            aria-pressed={picked?.id === s.id}
            className={`normal-case rounded-3xl overflow-hidden border-4 text-left ${picked?.id === s.id ? "border-cream" : "border-transparent"}`}
          >
            <div className="aspect-[3/4] bg-cream/10 flex items-center justify-center">
              {s.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.imageUrl} alt={s.name} className="w-full h-full object-cover" loading="lazy" />
              ) : (
                <span className="font-display text-3xl px-4 text-center">{s.name}</span>
              )}
            </div>
            <div className="p-3 text-2xl font-semibold bg-cream/5">{s.name}</div>
          </button>
        ))}
      </div>
      <button
        className={`${primary} sticky bottom-8`}
        disabled={!picked || busy}
        onClick={async () => {
          if (!picked) return;
          setBusy(true);
          try {
            await boothPost("style", { sessionId, styleId: picked.id });
            onChosen(picked);
          } catch {
            setBusy(false);
          }
        }}
      >
        {copy.style.next}
      </button>
    </main>
  );
}

function PayStep({
  cfg,
  sessionId,
  failed,
  onOk,
  onFail,
  onBack,
}: {
  cfg: BoothPublicConfig;
  sessionId: string;
  failed: boolean;
  onOk: () => void;
  onFail: () => void;
  onBack: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const attempt = useRef(0);
  const keyRef = useRef(crypto.randomUUID());
  return (
    <Screen title={copy.pay.title}>
      {failed && <p className="text-2xl text-amber max-w-2xl">{copy.pay.failed}</p>}
      <button
        className={`${primary} text-3xl px-16 py-7`}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            // Same key for repeated taps within one attempt: charged once.
            await boothPost("pay", { sessionId, attempt: attempt.current }, keyRef.current);
            onOk();
          } catch (e) {
            if (e instanceof BoothApiError && e.status === 402) {
              attempt.current += 1;
              keyRef.current = crypto.randomUUID();
            }
            onFail();
            setBusy(false);
          }
        }}
      >
        {busy ? copy.pay.processing : fmt(copy.pay.tapToPay, { price: price(cfg.priceCents) })}
      </button>
      <button className={secondary} onClick={onBack} disabled={busy}>{copy.common.back}</button>
    </Screen>
  );
}

function ShootAndFinish({
  cfg,
  state,
  cameraAllowed,
  onStream,
  dispatch,
  onDone,
}: {
  cfg: BoothPublicConfig;
  state: ReturnType<typeof reducer>;
  cameraAllowed: boolean;
  onStream: (s: MediaStream | null) => void;
  dispatch: (e: Parameters<typeof reducer>[1]) => void;
  onDone: () => void;
}) {
  const [strip, setStrip] = useState<string | null>(null);
  const [viewQr, setViewQr] = useState<string | null>(null);
  const [printed, setPrinted] = useState<"pending" | "ok" | "failed">("pending");
  const [emailed, setEmailed] = useState(false);
  const [error, setError] = useState(false);
  const keys = useRef({ compose: crypto.randomUUID(), deliver: crypto.randomUUID(), strip: crypto.randomUUID() });
  const sessionId = state.sessionId!;

  const stylize = useCallback(
    async (frameIndex: number, dataUrl: string) => {
      try {
        const r = await boothPost<{ dataUrl: string; styled: boolean; reason?: string }>("tryon", { sessionId, frameIndex, dataUrl });
        // "off" means the booth isn't set to restyle photos: not a failure.
        return { dataUrl: r.dataUrl, failed: false };
      } catch {
        return { dataUrl, failed: cfg.liveTryOn };
      }
    },
    [sessionId, cfg.liveTryOn]
  );

  const finish = useCallback(
    async (frames: string[]) => {
      dispatch({ type: "CAPTURE_DONE" });
      setError(false);
      try {
        // Each shot (original + styled) was already saved by /tryon.
        const { viewUrl } = await boothPost<{ viewUrl: string }>("compose", { sessionId }, keys.current.compose);
        const stripUrl = await composeStrip({
          frames,
          styleName: state.style!.name,
          styleImageUrl: state.style!.imageUrl,
          viewUrl,
          config: cfg,
        });
        frames.length = 0;
        setStrip(stripUrl);
        setViewQr(await QRCode.toDataURL(viewUrl, { margin: 1, width: 360 }));
        await boothPost("capture-upload", { sessionId, kind: "strip", dataUrl: stripUrl }, keys.current.strip);
        dispatch({ type: "COMPOSED" });
        // Print, then email. A printer problem never blocks the email.
        const p = await browserPrinter.print(stripUrl, cfg);
        setPrinted(p.ok ? "ok" : "failed");
        await boothPost("deliver", { sessionId }, keys.current.deliver);
        setEmailed(true);
        dispatch({ type: "DELIVERED" });
      } catch {
        setError(true);
      }
    },
    [cfg, dispatch, sessionId, state.style]
  );

  if (state.step === "capture") {
    if (!cameraAllowed) return <Screen title="One moment…">{null}</Screen>;
    return (
      <main className="min-h-[100dvh] flex flex-col items-center justify-center gap-6 px-8 pt-24 pb-10">
        <p className="text-2xl text-cream/75">{fmt(copy.strip.match, { style: state.style!.name })}</p>
        <Camera
          styleName={state.style!.name}
          stylize={stylize}
          shots={cfg.shotsPerStrip}
          retakesPerShot={cfg.retakesPerShot}
          countdownSeconds={cfg.countdownSeconds}
          onStream={onStream}
          onDone={finish}
        />
      </main>
    );
  }

  if (state.step === "compose" || !strip) {
    return (
      <Screen title={error ? "Hmm, that didn't finish." : "Making your strip…"}>
        {error && <p className="text-xl text-cream/70">Ask a Qoyl team member for help.</p>}
      </Screen>
    );
  }

  return (
    <main className="min-h-[100dvh] flex items-center justify-center gap-14 px-10 pt-20 pb-10">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={strip} alt="Your photo strip" className="h-[78vh] rounded-xl shadow-2xl" />
      <div className="flex flex-col items-start gap-6 max-w-xl">
        <h1 className="font-display text-5xl font-semibold">{copy.output.title}</h1>
        <p className="text-2xl">
          {printed === "pending" ? copy.output.printing : printed === "failed" ? copy.output.printFailed : ""}
        </p>
        {emailed && <p className="text-2xl">{fmt(copy.output.emailed, { email: maskEmail(state.email) })}</p>}
        {error && <p className="text-xl text-amber">We couldn&apos;t send the email yet. A team member can resend it.</p>}
        {viewQr && (
          <div className="flex items-center gap-5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={viewQr} alt="QR code to your result" className="h-40 w-40 rounded-xl bg-white p-2" />
            <p className="text-xl text-cream/80">{copy.output.scan}</p>
          </div>
        )}
        <button className={primary} onClick={onDone}>{copy.output.done}</button>
      </div>
    </main>
  );
}

function AutoExit({ text, onExit }: { text: string; onExit: () => void }) {
  useEffect(() => {
    const t = setTimeout(onExit, 8000);
    return () => clearTimeout(t);
  }, [onExit]);
  return (
    <Screen title={text}>
      <button className={primary} onClick={onExit}>OK</button>
    </Screen>
  );
}

function StaffCorner({ onOpen }: { onOpen: () => void }) {
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  return (
    <div
      aria-hidden
      className="fixed top-0 left-0 h-20 w-20 z-50"
      onPointerDown={() => (t.current = setTimeout(onOpen, 2500))}
      onPointerUp={() => t.current && clearTimeout(t.current)}
      onPointerLeave={() => t.current && clearTimeout(t.current)}
    />
  );
}
