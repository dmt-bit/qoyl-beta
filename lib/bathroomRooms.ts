// The rooms you can pick for My Bathroom. Each room is a photo plus the spot on
// that photo where the shower, the vanity and the routine wall's ring sits.
// Positions are fractions of the photo (0 to 1), so they follow the photo at
// any screen size. Photos are from Pexels (free to use, no credit required).

export type HotspotId = "shower" | "vanity" | "dashboard";

export interface BathroomRoom {
  id: string;
  name: string;
  tagline: string;
  src: string;
  thumb: string;
  /** Pixel size of the photo, used to keep the rings glued to it. */
  width: number;
  height: number;
  spots: Record<HotspotId, { x: number; y: number }>;
}

export const DEFAULT_ROOM_ID = "classic";

export const BATHROOM_ROOMS: BathroomRoom[] = [
  {
    id: "classic",
    name: "Classic Luxe",
    tagline: "Warm stone and a soaking tub",
    src: "/bathroom-bg.jpg",
    thumb: "/bathroom-bg.jpg",
    width: 1024,
    height: 1024,
    spots: { vanity: { x: 0.82, y: 0.58 }, shower: { x: 0.24, y: 0.52 }, dashboard: { x: 0.52, y: 0.38 } },
  },
  {
    id: "forest-spa",
    name: "Forest Spa",
    tagline: "Warm wood and pine trees outside",
    src: "/bathrooms/forest-spa.jpg",
    thumb: "/bathrooms/forest-spa-thumb.jpg",
    width: 2000,
    height: 1333,
    spots: { vanity: { x: 0.24, y: 0.62 }, shower: { x: 0.8, y: 0.72 }, dashboard: { x: 0.5, y: 0.42 } },
  },
  {
    id: "midnight-slate",
    name: "Midnight Slate",
    tagline: "Moody stone and glowing mirrors",
    src: "/bathrooms/midnight-slate.jpg",
    thumb: "/bathrooms/midnight-slate-thumb.jpg",
    width: 2000,
    height: 1335,
    spots: { vanity: { x: 0.3, y: 0.68 }, shower: { x: 0.58, y: 0.5 }, dashboard: { x: 0.22, y: 0.3 } },
  },
  {
    id: "blush-boudoir",
    name: "Blush Boudoir",
    tagline: "Peach walls and a crystal chandelier",
    src: "/bathrooms/blush-boudoir.jpg",
    thumb: "/bathrooms/blush-boudoir-thumb.jpg",
    width: 2000,
    height: 1334,
    spots: { vanity: { x: 0.74, y: 0.56 }, shower: { x: 0.14, y: 0.3 }, dashboard: { x: 0.46, y: 0.4 } },
  },
  {
    id: "marble-penthouse",
    name: "Marble Penthouse",
    tagline: "Glass shower, gold lights, palm views",
    src: "/bathrooms/marble-penthouse.jpg",
    thumb: "/bathrooms/marble-penthouse-thumb.jpg",
    width: 2000,
    height: 1500,
    spots: { vanity: { x: 0.58, y: 0.58 }, shower: { x: 0.27, y: 0.52 }, dashboard: { x: 0.86, y: 0.7 } },
  },
  {
    id: "hotel-suite",
    name: "Hotel Suite",
    tagline: "Rose gold taps and a lit mirror",
    src: "/bathrooms/hotel-suite.jpg",
    thumb: "/bathrooms/hotel-suite-thumb.jpg",
    width: 2000,
    height: 1125,
    spots: { vanity: { x: 0.5, y: 0.72 }, shower: { x: 0.21, y: 0.45 }, dashboard: { x: 0.5, y: 0.38 } },
  },
  {
    id: "golden-marble",
    name: "Golden Marble",
    tagline: "Veined marble that glows after dark",
    src: "/bathrooms/golden-marble.jpg",
    thumb: "/bathrooms/golden-marble-thumb.jpg",
    width: 2000,
    height: 2000,
    spots: { vanity: { x: 0.4, y: 0.56 }, shower: { x: 0.7, y: 0.42 }, dashboard: { x: 0.24, y: 0.38 } },
  },
];

export function getRoom(id: string | null | undefined): BathroomRoom {
  return BATHROOM_ROOMS.find((r) => r.id === id) ?? BATHROOM_ROOMS[0];
}

/**
 * How the photo fills a screen of cw by ch: scaled until it covers the screen,
 * with sideways overflow left to scroll (tall phones) and any extra height
 * trimmed evenly top and bottom (wide screens).
 */
export function fitRoom(room: BathroomRoom, cw: number, ch: number) {
  const scale = Math.max(cw / room.width, ch / room.height);
  const w = room.width * scale;
  const h = room.height * scale;
  return { w, h, offsetY: Math.min(0, (ch - h) / 2), scrolls: w > cw + 1 };
}

/** Where a spot lands on screen inside the scrolling photo, kept clear of the buttons. */
export function spotPosition(
  room: BathroomRoom,
  id: HotspotId,
  cw: number,
  ch: number,
  edgeTop = 110,
  edgeBottom = 150
) {
  const { w, h, offsetY } = fitRoom(room, cw, ch);
  const s = room.spots[id];
  const x = s.x * w;
  const y = Math.min(Math.max(s.y * h + offsetY, edgeTop), Math.max(edgeTop, ch - edgeBottom));
  return { x, y };
}

const storageKey = (userId: string | null | undefined) => `qoyl_bathroom_room_${userId ?? "anon"}`;

export function readRoomId(userId: string | null | undefined): string {
  try {
    return getRoom(window.localStorage.getItem(storageKey(userId))).id;
  } catch {
    return DEFAULT_ROOM_ID;
  }
}

export function saveRoomId(userId: string | null | undefined, id: string) {
  try {
    window.localStorage.setItem(storageKey(userId), id);
  } catch {
    // Storage can be blocked; the choice then lasts until the page closes.
  }
}
