"use client";

// Hair quiz options, shared by the kiosk and the street sign-up page.

import type { CurlType, Porosity, StyleGoal } from "@/lib/booth/types";

export function CurlGlyph({ type }: { type: string }) {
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

export const CURLS: CurlType[] = ["1a", "1b", "1c", "2a", "2b", "2c", "3a", "3b", "3c", "4a", "4b", "4c"];
export const POROSITY: { v: Porosity; label: string; hint: string }[] = [
  { v: "low", label: "Low", hint: "Water beads up and takes a while to soak in" },
  { v: "medium", label: "Medium", hint: "Soaks in and holds moisture pretty well" },
  { v: "high", label: "High", hint: "Soaks in fast and dries fast" },
  { v: "not sure", label: "Not sure", hint: "No problem. We'll work it out" },
];
export const GOALS: { v: StyleGoal; label: string }[] = [
  { v: "definition", label: "Defined curls" },
  { v: "length", label: "Keep my length" },
  { v: "volume", label: "More volume" },
  { v: "protective", label: "Protective style" },
  { v: "sleek", label: "Sleek and smooth" },
  { v: "something_new", label: "Something new" },
];

