import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { isAuthorizedAdmin } from "@/lib/adminAuth";

// POST /api/admin/seed-face-shapes
// Backfills face_shapes_flattering on the styles table so the inspo
// browse strip can soft-rank by the user's face shape.
//
// Editorial rationale for each style:
//   oval    — most flattering face shape; almost all styles work
//   round   — elongating styles (high puff, sleek ponytail, long braids)
//   square  — softening styles (waves, curls, curtain bangs)
//   heart   — balanced styles that add width at the jaw (voluminous ends)
//   diamond — styles that add width at forehead/jaw (side parts, waves)
//   oblong  — styles that add width, not height (medium-length, side-swept)
//
// A style with no entry in face_shapes_flattering is treated as universal
// (all faces) by the sort logic — we only set it when there's a real
// editorial preference, not to exclude anyone.

const FACE_SHAPE_DATA: Record<string, string[]> = {
  // ── Type 1 — straight ───────────────────────────────────────────────────
  "sleek-straight": ["oval", "heart", "diamond"],         // elongating, suits narrower foreheads
  "blowout": ["oval", "square", "heart", "diamond", "oblong", "round"], // universally flattering
  "curtain-bangs": ["square", "heart", "oblong", "round"], // soft frame softens strong jaws / elongates rounds
  "sleek-ponytail": ["oval", "round", "diamond"],          // lifts and elongates
  "textured-blowout": ["oval", "square", "heart", "oblong"], // adds movement, softens angles

  // ── Type 2 — wavy ───────────────────────────────────────────────────────
  "beach-waves": ["oval", "square", "heart", "oblong"],    // soft waves break up jaw angles
  "wash-and-go": ["oval", "round", "square", "heart"],     // curl volume works for most
  "diffused-waves": ["oval", "square", "oblong"],           // gentle volume, balanced
  "half-up-wavy": ["oval", "heart", "diamond", "oblong"],  // keeps crown height moderate

  // ── Type 3 — curly ──────────────────────────────────────────────────────
  "twist-out": ["oval", "round", "square", "heart"],        // curl definition on all sides
  "braid-out": ["oval", "round", "square", "heart", "oblong"],
  "box-braids": ["oval", "round", "heart", "diamond"],      // length elongates round faces
  "knotless-braids": ["oval", "round", "heart", "diamond"],
  "silk-press": ["oval", "heart", "square", "oblong"],      // sleek elongation
  "high-puff": ["oval", "round", "oblong"],                 // height elongates, works round

  // ── Type 4 — coily ──────────────────────────────────────────────────────
  "bantu-knots": ["oval", "heart", "oblong"],               // symmetrical, adds interest at top
  "faux-locs": ["oval", "round", "heart", "diamond"],       // length + texture flatters most
  "passion-twists": ["oval", "round", "heart", "diamond"],
  "goddess-braids": ["oval", "round", "square", "oblong"],  // structured, elongating
  "locs": ["oval", "round", "heart", "diamond", "oblong"],  // versatile once established
  "twa": ["oval", "round", "heart", "diamond"],             // close crop flatters defined features
};

export async function POST(request: Request) {
  if (!isAuthorizedAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const admin = getSupabaseAdmin();
  let updated = 0;
  const errors: string[] = [];

  for (const [slug, shapes] of Object.entries(FACE_SHAPE_DATA)) {
    const { error } = await admin
      .from("styles")
      .update({ face_shapes_flattering: shapes })
      .eq("slug", slug);

    if (error) {
      errors.push(`${slug}: ${error.message}`);
    } else {
      updated++;
    }
  }

  return NextResponse.json({
    ok: errors.length === 0,
    updated,
    total: Object.keys(FACE_SHAPE_DATA).length,
    errors: errors.length > 0 ? errors : undefined,
  });
}
