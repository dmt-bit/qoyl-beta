import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { normalizeShortCode } from "@/lib/booth/codes";
import { BOOTH_COLORS, BOOTH_LOOKS } from "@/lib/boothLooks";
import { clientIp, rateLimitOk } from "@/lib/rateLimit";

// Public. The /c/<code> page calls this when someone opens their strip's QR:
// it counts the scan and says what the code is for, without revealing anything
// private. Body: { code }.
export async function POST(request: Request) {
  if (!(await rateLimitOk(`booth-scan:${clientIp(request)}`, 60, 3600))) {
    return NextResponse.json({ error: "Too many tries. Try again shortly." }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  const code = normalizeShortCode(String(body?.code ?? ""));
  if (!code) return NextResponse.json({ error: "That code does not look right." }, { status: 400 });

  const admin = getSupabaseAdmin();
  const { data: g } = await admin
    .from("booth_guests")
    .select("id, look_id, color_id, no_style, scan_count, first_scanned_at, claimed_at")
    .eq("short_code", code)
    .maybeSingle();
  if (!g) return NextResponse.json({ error: "We could not find that strip." }, { status: 404 });

  // count: false lets the page re-check the code after sign-in without counting a second scan.
  if (body?.count !== false) {
    await admin
      .from("booth_guests")
      .update({ scan_count: (g.scan_count ?? 0) + 1, first_scanned_at: g.first_scanned_at ?? new Date().toISOString() })
      .eq("id", g.id);
  }

  const look = BOOTH_LOOKS.find((l) => l.id === g.look_id);
  const color = BOOTH_COLORS.find((c) => c.id === g.color_id);
  return NextResponse.json({
    code,
    kind: g.no_style ? "photos" : "look",
    look_name: look?.name ?? null,
    color_label: color?.label ?? null,
    claimed: Boolean(g.claimed_at),
  });
}
