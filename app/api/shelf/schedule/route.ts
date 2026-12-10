import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { buildShelfSchedule } from "@/lib/shelfSchedule";
import { toIsoDate } from "@/lib/routineCalendar";
import type { CartItem } from "@/lib/styleCart";

// GET /api/shelf/schedule?user_id=...&today=YYYY-MM-DD
// What the routine asks for today and the next few days, for the My Bathroom
// pop-ups. `today` is the person's local date from the browser, so the
// evening in the US does not roll over to tomorrow early (the server clock is
// UTC). No product scoring here, so it is quick.
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("user_id");
  if (!userId) {
    return NextResponse.json({ error: "user_id is required." }, { status: 400 });
  }
  const todayParam = searchParams.get("today");
  const todayIso = todayParam && /^\d{4}-\d{2}-\d{2}$/.test(todayParam) ? todayParam : toIsoDate(new Date());

  const admin = getSupabaseAdmin();
  const [{ data: profile }, { data: cart }] = await Promise.all([
    admin
      .from("hair_profiles")
      .select("curl_type, porosity, scalp_condition, hair_concerns, routine_focus, routine_start_date")
      .eq("user_id", userId)
      .maybeSingle(),
    admin
      .from("style_cart")
      .select("items")
      .eq("user_id", userId)
      .is("style_match_id", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (!profile) {
    return NextResponse.json({ schedule: null });
  }

  const items: CartItem[] = Array.isArray(cart?.items) ? (cart!.items as CartItem[]) : [];
  const hasPreShampoo = items.some((i) => i.routine_category === "pre-shampoo");

  const schedule = buildShelfSchedule(
    {
      curl_type: profile.curl_type ?? null,
      porosity: profile.porosity ?? null,
      scalp_condition: profile.scalp_condition ?? null,
      hair_concerns: profile.hair_concerns ?? null,
      routine_focus: profile.routine_focus ?? null,
      routine_start_date: profile.routine_start_date ?? null,
    },
    { todayIso, hasPreShampoo }
  );
  return NextResponse.json({ schedule });
}
