"use client";

import { useState } from "react";

// On-screen keyboard for the touchscreen. The kiosk never opens the
// device's own keyboard: inputs are read-only and driven from here.

const EMAIL_ROWS = [
  ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
  ["z", "x", "c", "v", "b", "n", "m", "_", "-"],
];
const TEXT_ROWS = [
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
  ["z", "x", "c", "v", "b", "n", "m", "'", "-"],
];
const NUM_ROWS = [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["0"]];

export type KeyboardLayout = "email" | "text" | "pin";

export default function Keyboard({
  layout,
  value,
  onChange,
  maxLength = 120,
}: {
  layout: KeyboardLayout;
  value: string;
  onChange: (v: string) => void;
  maxLength?: number;
}) {
  const [shift, setShiftState] = useState(layout === "text");
  const rows = layout === "email" ? EMAIL_ROWS : layout === "pin" ? NUM_ROWS : TEXT_ROWS;
  const press = (k: string) => {
    if (value.length >= maxLength) return;
    const ch = layout === "text" && shift ? k.toUpperCase() : k;
    onChange(value + ch);
    if (shift) setShiftState(false);
  };
  const key =
    "h-14 min-w-[3.25rem] flex-1 rounded-xl bg-cream/10 text-2xl font-medium active:bg-cream/30 transition-colors";

  return (
    <div className="w-full max-w-3xl mx-auto space-y-2" role="group" aria-label="Keyboard">
      {rows.map((row, i) => (
        <div key={i} className="flex gap-2 justify-center">
          {row.map((k) => (
            <button key={k} type="button" className={key} onClick={() => press(k)}>
              {layout === "text" && shift ? k.toUpperCase() : k}
            </button>
          ))}
        </div>
      ))}
      <div className="flex gap-2 justify-center">
        {layout === "email" && (
          <>
            <button type="button" className={key} onClick={() => press("@")}>@</button>
            <button type="button" className={key} onClick={() => press(".")}>.</button>
            <button type="button" className={`${key} text-xl`} onClick={() => onChange((value + ".com").slice(0, maxLength))}>.com</button>
            <button type="button" className={`${key} text-xl`} onClick={() => onChange((value + "@gmail.com").slice(0, maxLength))}>@gmail.com</button>
          </>
        )}
        {layout === "text" && (
          <>
            <button type="button" className={`${key} text-xl ${shift ? "bg-cream/40" : ""}`} onClick={() => setShiftState(!shift)}>⇧</button>
            <button type="button" className={`${key} flex-[4] text-xl`} onClick={() => press(" ")}>space</button>
          </>
        )}
        <button type="button" className={`${key} text-xl`} onClick={() => onChange(value.slice(0, -1))} aria-label="Delete">⌫</button>
      </div>
    </div>
  );
}
