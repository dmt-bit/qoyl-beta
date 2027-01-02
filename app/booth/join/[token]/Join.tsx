"use client";

// Street mode, on the guest's own phone: 18+ check, email, consent with a
// typed-name signature, the 3-tap hair quiz, and one look for the strip.
// Nothing is sent until the last tap.

import { useEffect, useState } from "react";
import copy from "@/content/booth/copy.v0-DRAFT.json";
import consentCopy from "@/content/booth/consent.v0-DRAFT.json";
import type { BoothStyle, CurlType, Porosity, StyleGoal } from "@/lib/booth/types";
import { isValidEmail } from "@/lib/booth/validate";
import { CURLS, CurlGlyph, GOALS, POROSITY } from "../../_components/intakeOptions";

const J = copy.join;
const btn = "w-full rounded-full bg-dark text-cream py-4 text-lg font-semibold disabled:opacity-30";
const card = (on: boolean) =>
  `normal-case rounded-2xl border-2 p-3 flex flex-col items-center justify-center gap-1 ${on ? "bg-dark text-cream border-dark" : "border-dark/20 bg-white"}`;

function Box({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex items-start gap-3 rounded-2xl border-2 border-dark/15 bg-white p-4 text-base leading-snug">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-6 w-6 shrink-0 accent-black" />
      <span>{children}</span>
    </label>
  );
}

export default function Join({ token, photoToStyleMatch }: { token: string; photoToStyleMatch: boolean }) {
  const [valid, setValid] = useState<boolean | null>(null);
  const [page, setPage] = useState(0);
  const [adult, setAdult] = useState<null | boolean>(null);
  const [email, setEmail] = useState("");
  const [a1, setA1] = useState(false);
  const [a2, setA2] = useState(false);
  const [b, setB] = useState(false);
  const [sig, setSig] = useState("");
  const [curl, setCurl] = useState<CurlType | null>(null);
  const [porosity, setPorosity] = useState<Porosity | null>(null);
  const [goal, setGoal] = useState<StyleGoal | null>(null);
  const [styles, setStyles] = useState<BoothStyle[] | null>(null);
  const [style, setStyle] = useState<BoothStyle | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [doneStyle, setDoneStyle] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/booth/street/join?token=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setValid(!!d.valid))
      .catch(() => setValid(false));
  }, [token]);

  useEffect(() => {
    if (page !== 4 || !curl) return;
    fetch(`/api/booth/street/styles?token=${encodeURIComponent(token)}&curl=${curl}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setStyles(d.styles ?? []))
      .catch(() => setValid(false));
  }, [page, curl, token]);

  const sigOk = sig.trim().replace(/\s+/g, " ").length >= 3 && sig.trim().includes(" ");
  const step0Ok = adult === true && isValidEmail(email) && a1 && sigOk;

  const submit = async () => {
    if (!style || !curl || !porosity || !goal) return;
    setBusy(true);
    setErr("");
    const r = await fetch("/api/booth/street/join", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        token,
        email,
        consent: { a1, a2: photoToStyleMatch && a2, b, c: false, isMinor: false, signatureName: sig },
        intake: { curlType: curl, porosity, goal },
        styleId: style.id,
      }),
    }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (r?.ok) {
      setDoneStyle(d.styleName ?? style.name);
      setSig("");
      setEmail("");
    } else if (r?.status === 410) setValid(false);
    else setErr(J.error);
  };

  const shell = (children: React.ReactNode) => (
    <main className="min-h-[100dvh] bg-cream text-dark px-5 py-8">
      <div className="max-w-md mx-auto flex flex-col gap-5">
        <span className="font-display text-3xl font-bold">qoyl</span>
        {children}
      </div>
    </main>
  );

  if (valid === null) return shell(<p className="text-lg">Loading…</p>);
  if (doneStyle)
    return shell(
      <>
        <h1 className="font-display text-4xl font-semibold normal-case">{J.done}</h1>
        <p className="text-xl">{J.doneBody.replace("{style}", doneStyle)}</p>
      </>
    );
  if (!valid) return shell(<p className="text-xl">{J.expired}</p>);
  if (adult === false) return shell(<p className="text-xl">{J.adultsOnly}</p>);

  if (page === 0)
    return shell(
      <>
        <h1 className="font-display text-3xl font-semibold normal-case">{J.hello}</h1>
        <p className="text-base text-dark/75">{J.intro}</p>
        <div className="flex gap-3">
          <button type="button" className={`${card(adult === true)} flex-1 py-4 text-lg font-semibold`} onClick={() => setAdult(true)}>
            {J.adultCheck}
          </button>
          <button type="button" className={`${card(false)} flex-1 py-4 text-lg`} onClick={() => setAdult(false)}>
            I&apos;m under 18
          </button>
        </div>
        {adult && (
          <>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">{J.emailLabel}</span>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="rounded-xl border-2 border-dark/20 bg-white px-4 py-3 text-lg"
              />
              <span className="text-sm text-dark/60">{J.emailHelp}</span>
            </label>
            <Box checked={a1} onChange={setA1}>{consentCopy.boxes.a1.label} (required)</Box>
            {photoToStyleMatch && <Box checked={a2} onChange={setA2}>{consentCopy.boxes.a2.label}</Box>}
            <Box checked={b} onChange={setB}>{consentCopy.boxes.b.label}</Box>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">{J.signatureLabel}</span>
              <input
                type="text"
                autoComplete="name"
                value={sig}
                onChange={(e) => setSig(e.target.value)}
                className="rounded-xl border-2 border-dark/20 bg-white px-4 py-3 text-lg italic"
              />
              <span className="text-sm text-dark/60">{J.signatureHelp}</span>
            </label>
            <p className="text-sm text-dark/60">{consentCopy.streetNote} {consentCopy.footer}</p>
            <p className="text-xs text-dark/40">{consentCopy.version}</p>
            <button type="button" className={btn} disabled={!step0Ok} onClick={() => setPage(1)}>
              {J.continue}
            </button>
          </>
        )}
      </>
    );

  if (page === 1)
    return shell(
      <>
        <h1 className="font-display text-3xl font-semibold normal-case">{copy.intake.hairType}</h1>
        <div className="grid grid-cols-3 gap-3">
          {CURLS.map((c) => (
            <button key={c} type="button" className={card(curl === c)} onClick={() => { setCurl(c); setPage(2); }}>
              <CurlGlyph type={c} />
              <span className="font-mono">{c.toUpperCase()}</span>
            </button>
          ))}
        </div>
        <button type="button" className={`${card(false)} py-3`} onClick={() => { setCurl("not_sure"); setPage(2); }}>Not sure</button>
      </>
    );

  if (page === 2)
    return shell(
      <>
        <h1 className="font-display text-3xl font-semibold normal-case">{copy.intake.porosity}</h1>
        {POROSITY.map((p) => (
          <button key={p.v} type="button" className={`${card(porosity === p.v)} items-start text-left`} onClick={() => { setPorosity(p.v); setPage(3); }}>
            <span className="text-xl font-semibold">{p.label}</span>
            <span className="text-sm opacity-70">{p.hint}</span>
          </button>
        ))}
        <button type="button" className="underline" onClick={() => setPage(1)}>{copy.common.back}</button>
      </>
    );

  if (page === 3)
    return shell(
      <>
        <h1 className="font-display text-3xl font-semibold normal-case">{copy.intake.goal}</h1>
        <div className="grid grid-cols-2 gap-3">
          {GOALS.map((g) => (
            <button key={g.v} type="button" className={`${card(goal === g.v)} py-5 text-lg font-semibold`} onClick={() => { setGoal(g.v); setPage(4); }}>
              {g.label}
            </button>
          ))}
        </div>
        <button type="button" className="underline" onClick={() => setPage(2)}>{copy.common.back}</button>
      </>
    );

  return shell(
    <>
      <h1 className="font-display text-3xl font-semibold normal-case">{copy.style.title}</h1>
      <p className="text-base text-dark/75">{copy.style.body}</p>
      {!styles && <p>Loading looks…</p>}
      <div className="grid grid-cols-2 gap-3">
        {styles?.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={style?.id === s.id}
            onClick={() => setStyle(s)}
            className={`normal-case rounded-2xl overflow-hidden border-4 text-left bg-white ${style?.id === s.id ? "border-dark" : "border-transparent"}`}
          >
            <div className="aspect-[3/4] bg-dark/5 flex items-center justify-center">
              {s.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.imageUrl} alt={s.name} className="w-full h-full object-cover" loading="lazy" />
              ) : (
                <span className="font-display text-xl px-3 text-center">{s.name}</span>
              )}
            </div>
            <div className="p-2 font-semibold">{s.name}</div>
          </button>
        ))}
      </div>
      {err && <p className="text-red-700">{err}</p>}
      <button type="button" className={`${btn} sticky bottom-4`} disabled={!style || busy} onClick={submit}>
        {busy ? "…" : J.submit}
      </button>
      <button type="button" className="underline" onClick={() => setPage(3)}>{copy.common.back}</button>
    </>
  );
}
