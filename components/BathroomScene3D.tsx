"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BATHROOM_ROOMS, fitRoom, spotPosition, type BathroomRoom, type HotspotId } from "@/lib/bathroomRooms";

export interface SceneProps {
  room: BathroomRoom;
  onRoomChange: (id: string) => void;
  onHotspot: (id: "shower" | "vanity" | "dashboard") => void;
  onExit?: () => void;
  fullViewport?: boolean;
  wallInfo?: { greeting: string; chips: string[]; routineLines: string[] };
  hud?: {
    total: number;
    hasPrice: boolean;
    totalCount: number;
    onShare: () => void;
    onShopAll: () => void;
  };
}

// Where each ring sits comes from the chosen room (lib/bathroomRooms.ts).
const HOTSPOTS: { id: HotspotId; label: string }[] = [
  { id: "vanity", label: "Vanity" },
  { id: "shower", label: "Shower" },
  { id: "dashboard", label: "Routine" },
];


function HotspotButton({
  id, label, left, top, hovered, onHover, onClick,
}: {
  id: HotspotId; label: string; left: number; top: number; hovered: boolean;
  onHover: (id: string | null) => void; onClick: () => void;
}) {
  return (
          <button
            type="button"
            onClick={onClick}
            onMouseEnter={() => onHover(id)}
            onMouseLeave={() => onHover(null)}
            style={{
              position: "absolute",
              left,
              top,
              transform: "translate(-50%, -50%)",
              cursor: "pointer",
              background: "none",
              border: "none",
              padding: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 8,
            }}
            aria-label={`Open ${label}`}
          >
            {/* Ring + dot */}
            <div style={{ position: "relative", width: 52, height: 52 }}>
              {/* Outer pulse ring */}
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  borderRadius: "50%",
                  border: "1.5px solid rgba(200,168,106,0.55)",
                  animation: "hsRing 2.4s ease-out infinite",
                  transform: hovered ? "scale(1.3)" : "scale(1)",
                  opacity: hovered ? 0 : 1,
                  transition: "opacity 0.2s",
                }}
              />
              {/* Middle ring */}
              <div
                style={{
                  position: "absolute",
                  inset: 10,
                  borderRadius: "50%",
                  border: `1.5px solid rgba(200,168,106,${hovered ? "0.95" : "0.72"})`,
                  boxShadow: hovered
                    ? "0 0 18px 4px rgba(200,168,106,0.35)"
                    : "0 0 8px 2px rgba(200,168,106,0.18)",
                  transition: "all 0.2s ease",
                  backdropFilter: "blur(2px)",
                }}
              />
              {/* Center dot */}
              <div
                style={{
                  position: "absolute",
                  inset: "50%",
                  transform: "translate(-50%,-50%)",
                  width: hovered ? 14 : 10,
                  height: hovered ? 14 : 10,
                  borderRadius: "50%",
                  background: hovered
                    ? "rgba(200,168,106,1)"
                    : "rgba(200,168,106,0.9)",
                  boxShadow: hovered
                    ? "0 0 12px 4px rgba(200,168,106,0.6)"
                    : "0 0 6px 2px rgba(200,168,106,0.35)",
                  transition: "all 0.2s ease",
                }}
              />
            </div>

            {/* Label chip */}
            <div
              style={{
                fontSize: 10,
                fontWeight: 500,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                color: hovered ? "#F0D890" : "rgba(240,216,144,0.85)",
                background: hovered
                  ? "rgba(28,20,12,0.72)"
                  : "rgba(28,20,12,0.52)",
                backdropFilter: "blur(8px)",
                padding: "4px 10px",
                borderRadius: 100,
                border: `1px solid rgba(200,168,106,${hovered ? "0.55" : "0.3"})`,
                fontFamily: "'DM Sans', sans-serif",
                transition: "all 0.2s ease",
                whiteSpace: "nowrap",
              }}
            >
              {label}
            </div>
          </button>
  );
}

export default function BathroomScene3D({ room, onRoomChange, onHotspot, onExit, fullViewport, hud }: SceneProps) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [scrollX, setScrollX] = useState(0);

  // Keep track of the screen size so the rings stay on the photo.
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fit = size.w > 0 ? fitRoom(room, size.w, size.h) : null;

  // On a tall phone the room is wider than the screen: start on the routine ring
  // and let people swipe sideways to look around.
  useEffect(() => {
    const sc = scrollRef.current;
    if (!sc || !fit || size.w === 0) return;
    const mid = spotPosition(room, "dashboard", size.w, size.h).x;
    sc.scrollLeft = Math.max(0, mid - size.w / 2);
    setScrollX(sc.scrollLeft);
    // Only when the room or the screen shape changes, not on every resize tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id, Math.round(size.w / 40), Math.round(size.h / 40)]);

  return (
    <div
      ref={rootRef}
      style={{
        position: "relative",
        width: "100%",
        height: fullViewport ? "100%" : "100%",
        overflow: "hidden",
        background: "#1A1510",
      }}
    >
      {/* The room photo and its rings scroll sideways together when the screen is narrow. */}
      <div
        ref={scrollRef}
        onScroll={(e) => setScrollX(e.currentTarget.scrollLeft)}
        style={{ position: "absolute", inset: 0, overflowX: fit?.scrolls ? "auto" : "hidden", overflowY: "hidden", scrollbarWidth: "none", WebkitOverflowScrolling: "touch" }}
      >
        <div
          key={room.id}
          style={{ position: "relative", width: fit?.w ?? "100%", height: "100%", animation: "roomIn 0.6s ease both" }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={room.src}
            alt={room.name}
            draggable={false}
            style={{
              position: "absolute", left: 0, top: fit?.offsetY ?? 0,
              width: fit?.w ?? "100%", height: fit?.h ?? "100%", maxWidth: "none", display: "block",
              objectFit: "cover", userSelect: "none",
            }}
          />
          {fit && HOTSPOTS.map(({ id, label }) => {
            const { x, y } = spotPosition(room, id, size.w, size.h);
            return (
              <HotspotButton
                key={id}
                id={id}
                label={label}
                left={x}
                top={y}
                hovered={hovered === id}
                onHover={setHovered}
                onClick={() => onHotspot(id)}
              />
            );
          })}
        </div>
      </div>

      {/* Subtle dark vignette to help hotspots read */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 40%, rgba(0,0,0,0.28) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Back / exit button */}
      {onExit && (
        <button
          type="button"
          onClick={onExit}
          style={{
            position: "absolute",
            top: 48,
            left: 20,
            zIndex: 10,
            display: "flex",
            alignItems: "center",
            gap: 7,
            padding: "9px 16px 9px 12px",
            borderRadius: 100,
            border: "1.5px solid rgba(255,255,255,0.22)",
            background: "rgba(14,10,6,0.52)",
            backdropFilter: "blur(12px)",
            cursor: "pointer",
            fontSize: 12,
            fontWeight: 500,
            letterSpacing: "0.06em",
            fontFamily: "'DM Sans', sans-serif",
            color: "#F8F3EC",
            whiteSpace: "nowrap",
          }}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 11.5L4.5 7 9 2.5" />
          </svg>
          dashboard
        </button>
      )}

      {/* Rings that are off to the side on a narrow screen: tap to slide over to them. */}
      {fit?.scrolls && HOTSPOTS.map(({ id, label }) => {
        const { x, y } = spotPosition(room, id, size.w, size.h);
        const rel = x - scrollX;
        if (rel > 36 && rel < size.w - 36) return null;
        const left = rel <= 36;
        return (
          <button
            key={`edge-${id}`}
            type="button"
            onClick={() => scrollRef.current?.scrollTo({ left: Math.max(0, x - size.w / 2), behavior: "smooth" })}
            aria-label={`Slide to the ${label.toLowerCase()}`}
            style={{
              position: "absolute", top: y, [left ? "left" : "right"]: 10, transform: "translateY(-50%)", zIndex: 5,
              display: "flex", alignItems: "center", gap: 6, padding: "7px 12px", borderRadius: 100,
              border: "1px solid rgba(200,168,106,0.5)", background: "rgba(28,20,12,0.6)", backdropFilter: "blur(8px)",
              color: "#F0D890", fontSize: 10, fontWeight: 500, letterSpacing: "0.14em", textTransform: "uppercase",
              fontFamily: "'DM Sans', sans-serif", cursor: "pointer", animation: "edgeNudge 1.6s ease-in-out infinite",
            }}
          >
            {left && <span aria-hidden="true">{"\u2039"}</span>}
            {label}
            {!left && <span aria-hidden="true">{"\u203A"}</span>}
          </button>
        );
      })}

      {/* Room picker */}
      <button
        type="button"
        onClick={() => setPicking((v) => !v)}
        aria-expanded={picking}
        style={{
          position: "absolute", top: onExit ? 92 : 48, left: 20, zIndex: 10,
          display: "flex", alignItems: "center", gap: 8, padding: "9px 16px 9px 12px",
          borderRadius: 100, border: "1.5px solid rgba(255,255,255,0.22)",
          background: "rgba(14,10,6,0.52)", backdropFilter: "blur(12px)", cursor: "pointer",
          fontSize: 12, fontWeight: 500, letterSpacing: "0.06em", fontFamily: "'DM Sans', sans-serif",
          color: "#F8F3EC", whiteSpace: "nowrap",
        }}
      >
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true">
          <rect x="1.5" y="1.5" width="5.2" height="5.2" rx="1.2" />
          <rect x="9.3" y="1.5" width="5.2" height="5.2" rx="1.2" />
          <rect x="1.5" y="9.3" width="5.2" height="5.2" rx="1.2" />
          <rect x="9.3" y="9.3" width="5.2" height="5.2" rx="1.2" />
        </svg>
        {room.name}
      </button>

      {picking && (
        <>
          <div onClick={() => setPicking(false)} style={{ position: "absolute", inset: 0, zIndex: 11 }} aria-hidden="true" />
          <div
            role="listbox"
            aria-label="Choose your bathroom"
            style={{
              position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 12,
              padding: `18px 0 ${size.w < 640 ? 84 : 26}px`,
              background: "linear-gradient(to top, rgba(14,10,6,0.94) 0%, rgba(14,10,6,0.82) 70%, rgba(14,10,6,0) 100%)",
              animation: "roomSheet 0.35s cubic-bezier(0.32,0.72,0,1) both",
            }}
          >
            <p style={{ margin: "0 22px 12px", fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase", color: "rgba(240,216,144,0.9)", fontFamily: "'DM Sans', sans-serif" }}>
              Pick your bathroom
            </p>
            <div style={{ display: "flex", gap: 12, overflowX: "auto", padding: "0 22px 4px", scrollSnapType: "x proximity", scrollbarWidth: "none" }}>
              {BATHROOM_ROOMS.map((r) => {
                const active = r.id === room.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => { onRoomChange(r.id); setPicking(false); }}
                    style={{
                      flex: "0 0 auto", width: 150, padding: 0, border: "none", background: "none", cursor: "pointer",
                      textAlign: "left", scrollSnapAlign: "start", fontFamily: "'DM Sans', sans-serif",
                    }}
                  >
                    <div
                      style={{
                        width: 150, height: 100, borderRadius: 14, overflow: "hidden", position: "relative",
                        border: `2px solid ${active ? "#C8A86A" : "rgba(255,255,255,0.18)"}`,
                        boxShadow: active ? "0 0 0 3px rgba(200,168,106,0.28), 0 8px 24px rgba(0,0,0,0.5)" : "0 6px 18px rgba(0,0,0,0.4)",
                        transform: active ? "translateY(-4px)" : "none", transition: "transform 0.2s, border-color 0.2s",
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={r.thumb} alt="" loading="lazy" draggable={false} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                      {active && (
                        <span style={{ position: "absolute", top: 7, right: 7, width: 20, height: 20, borderRadius: "50%", background: "#C8A86A", color: "#1A1410", display: "grid", placeItems: "center", fontSize: 12, fontWeight: 700 }}>{"\u2713"}</span>
                      )}
                    </div>
                    <div style={{ marginTop: 8, fontSize: 13, fontWeight: 600, color: "#F8F3EC" }}>{r.name}</div>
                    <div style={{ marginTop: 2, fontSize: 11, lineHeight: 1.3, color: "rgba(240,230,210,0.7)" }}>{r.tagline}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* Hint bar at top */}
      <div
        style={{
          position: "absolute",
          bottom: hud ? 112 : 20,
          left: "50%",
          transform: "translateX(-50%)",
          fontSize: 11,
          letterSpacing: "0.14em",
          textTransform: "uppercase",
          color: "rgba(240,216,144,0.75)",
          textShadow: "0 1px 8px rgba(0,0,0,0.6)",
          pointerEvents: "none",
          fontFamily: "'DM Sans', sans-serif",
          whiteSpace: "nowrap",
        }}
      >
        {fit?.scrolls ? "swipe to look around" : "tap a glowing ring to open"}
      </div>

      {/* HUD */}
      {hud && (
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            padding: "20px 28px 32px",
            background:
              "linear-gradient(to top, rgba(14,10,6,0.82) 0%, rgba(14,10,6,0.0) 100%)",
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <div>
            {hud.hasPrice && (
              <div
                style={{
                  fontSize: 30,
                  fontWeight: 300,
                  color: "#F8F3EC",
                  fontFamily: "'Cormorant Garamond', Georgia, serif",
                  letterSpacing: "0.02em",
                  lineHeight: 1,
                  textShadow: "0 2px 12px rgba(0,0,0,0.6)",
                }}
              >
                ${hud.total.toFixed(2)}
              </div>
            )}
            <div
              style={{
                fontSize: 11,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: "rgba(220,205,175,0.85)",
                marginTop: 5,
                fontFamily: "'DM Sans', sans-serif",
                textShadow: "0 1px 6px rgba(0,0,0,0.6)",
              }}
            >
              {hud.totalCount} {hud.totalCount === 1 ? "product" : "products"} on your shelf
            </div>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button
              type="button"
              onClick={hud.onShare}
              style={{
                padding: "11px 24px",
                borderRadius: 100,
                border: "1.5px solid rgba(255,255,255,0.22)",
                background: "rgba(255,255,255,0.09)",
                backdropFilter: "blur(14px)",
                cursor: "pointer",
                fontSize: 12,
                fontWeight: 500,
                letterSpacing: "0.07em",
                fontFamily: "'DM Sans', sans-serif",
                color: "#F8F3EC",
                whiteSpace: "nowrap",
              }}
            >
              Share shelf
            </button>
            <button
              type="button"
              onClick={hud.onShopAll}
              style={{
                padding: "11px 24px",
                borderRadius: 100,
                border: "none",
                background: "rgba(200,168,106,0.9)",
                cursor: "pointer",
                fontSize: 12,
                fontWeight: 500,
                letterSpacing: "0.07em",
                fontFamily: "'DM Sans', sans-serif",
                color: "#1A1410",
                whiteSpace: "nowrap",
              }}
            >
              Shop all
            </button>
          </div>
        </div>
      )}

      {/* Keyframe for pulse ring animation */}
      <style>{`
        @keyframes edgeNudge { 0%,100% { opacity: 0.85; } 50% { opacity: 1; box-shadow: 0 0 14px rgba(200,168,106,0.45); } }
        @keyframes roomIn { from { opacity: 0; transform: scale(1.03); } to { opacity: 1; transform: none; } }
        @keyframes roomSheet { from { transform: translateY(40px); opacity: 0; } to { transform: none; opacity: 1; } }
        @keyframes hsRing {
          0%   { transform: scale(0.9); opacity: 0.7; }
          70%  { transform: scale(1.6); opacity: 0; }
          100% { transform: scale(1.6); opacity: 0; }
        }
      `}</style>
    </div>
  );
}
