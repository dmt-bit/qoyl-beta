"use client";

import { useEffect, useState } from "react";
import type { BoothPublicConfig } from "@/lib/booth/config";
import { browserPrinter, price } from "@/lib/booth/client";
import Keyboard from "./Keyboard";
import { CAMERA_KEY } from "./Camera";

async function staff(pin: string, action: string, sessionId?: string) {
  const r = await fetch("/api/booth/staff", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pin, action, sessionId }),
  });
  return { ok: r.ok, data: await r.json().catch(() => ({})) };
}

const btn = "rounded-xl border-2 border-cream/40 px-5 py-3 text-lg active:bg-cream/10 disabled:opacity-30";

export default function StaffPanel({
  config,
  currentSessionId,
  onClose,
  onNextGuest,
}: {
  config: BoothPublicConfig;
  currentSessionId: string | null;
  onClose: () => void;
  onNextGuest: () => void;
}) {
  const [pin, setPin] = useState("");
  const [authed, setAuthed] = useState(false);
  const [err, setErr] = useState("");
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [camId, setCamId] = useState("");
  const [lookup, setLookup] = useState(currentSessionId ?? "");
  const [result, setResult] = useState<string>("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!authed) return;
    setCamId(localStorage.getItem(CAMERA_KEY) ?? "");
    navigator.mediaDevices
      ?.enumerateDevices()
      .then((d) => setCams(d.filter((x) => x.kind === "videoinput")))
      .catch(() => {});
  }, [authed]);

  return (
    <div className="fixed inset-0 z-[60] bg-dark/95 overflow-auto p-8 text-left">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex justify-between items-center">
          <h2 className="text-3xl font-semibold">Staff panel</h2>
          <button className={btn} onClick={onClose}>Close</button>
        </div>

        {!authed ? (
          <div className="space-y-4">
            <p className="text-xl">Enter the staff PIN.</p>
            <div className="text-4xl font-mono tracking-[0.5em] h-12">{"•".repeat(pin.length)}</div>
            <Keyboard layout="pin" value={pin} onChange={setPin} maxLength={12} />
            {err && <p className="text-amber">{err}</p>}
            <button
              className={btn}
              disabled={pin.length < 4}
              onClick={async () => {
                const r = await staff(pin, "verify");
                if (r.ok) setAuthed(true);
                else {
                  setErr("Wrong PIN.");
                  setPin("");
                }
              }}
            >
              Unlock
            </button>
          </div>
        ) : (
          <>
            <section className="space-y-2">
              <button className={`${btn} bg-cream text-dark font-semibold`} onClick={onNextGuest}>
                Next guest (wipe and reset)
              </button>
            </section>

            <section className="space-y-2 text-lg">
              <h3 className="text-xl font-semibold">This booth</h3>
              <p>
                Mode: <strong>{config.mode}</strong>
                {config.mode === "PAID" && ` · ${price(config.priceCents)}`} · Frame: <strong>{config.frameTemplate}</strong>
                {config.eventLine && ` · ${config.eventLine}`}
              </p>
              <p className="text-cream/60">
                Mode, price, event and frame are set in the deployment config ([PLACEHOLDER]: switch them from here
                once booth_events is wired up).
              </p>
              <p className="text-cream/60">Offline queue: not built yet (Phase 1 task 12).</p>
            </section>

            <section className="space-y-2">
              <h3 className="text-xl font-semibold">Camera</h3>
              <select
                className="bg-dark border border-cream/40 rounded-lg px-3 py-2 text-lg w-full"
                value={camId}
                onChange={(e) => {
                  setCamId(e.target.value);
                  if (e.target.value) localStorage.setItem(CAMERA_KEY, e.target.value);
                  else localStorage.removeItem(CAMERA_KEY);
                }}
              >
                <option value="">Default camera</option>
                {cams.map((c, i) => (
                  <option key={c.deviceId || i} value={c.deviceId}>
                    {c.label || `Camera ${i + 1}`}
                  </option>
                ))}
              </select>
              <button
                className={btn}
                onClick={async () => {
                  try {
                    const s = await navigator.mediaDevices.getUserMedia({
                      video: camId ? { deviceId: { exact: camId } } : true,
                    });
                    const t = s.getVideoTracks()[0];
                    setResult(`Camera OK: ${t.label || "camera"} ${JSON.stringify(t.getSettings().width)}px wide`);
                    s.getTracks().forEach((x) => x.stop());
                  } catch {
                    setResult("Camera test failed.");
                  }
                }}
              >
                Test camera
              </button>
            </section>

            <section className="space-y-2">
              <h3 className="text-xl font-semibold">Printer</h3>
              <button
                className={btn}
                onClick={async () => {
                  const c = document.createElement("canvas");
                  c.width = Math.round(config.strip.widthIn * config.strip.dpi);
                  c.height = Math.round(config.strip.heightIn * config.strip.dpi);
                  const x = c.getContext("2d")!;
                  x.fillStyle = "#fff";
                  x.fillRect(0, 0, c.width, c.height);
                  x.strokeStyle = "#000";
                  x.lineWidth = 6;
                  x.strokeRect(3, 3, c.width - 6, c.height - 6);
                  x.fillStyle = "#000";
                  x.font = `${c.width / 10}px sans-serif`;
                  x.textAlign = "center";
                  x.fillText("Qoyl print test", c.width / 2, c.height / 2);
                  const r = await browserPrinter.print(c.toDataURL("image/png"), config);
                  setResult(r.ok ? "Test print sent." : "Print failed.");
                }}
              >
                Test print ({config.strip.widthIn}×{config.strip.heightIn} in @ {config.strip.dpi} dpi)
              </button>
            </section>

            <section className="space-y-2">
              <h3 className="text-xl font-semibold">Session</h3>
              <input
                value={lookup}
                onChange={(e) => setLookup(e.target.value.trim())}
                placeholder="Session ID"
                className="w-full bg-dark border border-cream/40 rounded-lg px-3 py-2 text-lg font-mono"
              />
              <div className="flex flex-wrap gap-2">
                <button className={btn} disabled={!lookup} onClick={async () => setResult(JSON.stringify((await staff(pin, "status", lookup)).data, null, 2))}>
                  Status
                </button>
                <button className={btn} disabled={!lookup} onClick={async () => setResult(JSON.stringify((await staff(pin, "refund", lookup)).data))}>
                  Cancel / refund
                </button>
                {!confirmDelete ? (
                  <button className={btn} disabled={!lookup} onClick={() => setConfirmDelete(true)}>
                    Delete session…
                  </button>
                ) : (
                  <button
                    className={`${btn} border-red text-red`}
                    onClick={async () => {
                      setResult(JSON.stringify((await staff(pin, "delete", lookup)).data));
                      setConfirmDelete(false);
                    }}
                  >
                    Permanently delete photos, strip and consent record
                  </button>
                )}
              </div>
            </section>

            {result && <pre className="whitespace-pre-wrap text-base bg-cream/5 rounded-xl p-4">{result}</pre>}
          </>
        )}
      </div>
    </div>
  );
}
