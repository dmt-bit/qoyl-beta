import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { rankPosts } from "@/lib/tutorialRanking";
import { INSTALL_TYPE_OPTIONS, type InstallType } from "@/lib/installTypes";
import type { HairAdditionPreference } from "@/lib/hairAdditionPreference";

// posts' RLS policy ("Allow anon select", supabase/create_posts.sql)
// only grants the anon role read access, not authenticated - so a
// signed-in user's browser client (which sends their session JWT and is
// evaluated as authenticated, not anon) gets zero rows back from a
// direct client-side query. That's a pre-existing gap affecting other
// features too (e.g. the dashboard's "From the Qoyl feed" section is
// silently empty for every signed-in user) - out of scope to fix here,
// so this route sidesteps it the same way app/api/style-match/stylists
// does: read with the service-role key server-side instead.
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const styleName = searchParams.get("style_name") ?? "";
  const hairTypeFamily = searchParams.get("hair_type_family");

  const { data, error } = await getSupabaseAdmin()
    .from("posts")
    .select("slug, title, category, hero_image_url, excerpt, published_at, hair_type, content_type")
    .eq("content_type", "tutorial")
    .order("published_at", { ascending: false });

  if (error) {
    console.error("[style-match/tutorials] Failed to query posts:", error);
    return NextResponse.json({ posts: [] });
  }

  // Rank by the style, the install and the hair being added, rather than
  // accepting any post that shares one word with the style name.
  const installParam = searchParams.get("install_type");
  const installType = INSTALL_TYPE_OPTIONS.some((o) => o.value === installParam) ? (installParam as InstallType) : null;
  const matching = rankPosts(
    data ?? [],
    {
      styleName,
      installType,
      curlType: searchParams.get("curl_type"),
      hairPreference: searchParams.get("hair_preference") as HairAdditionPreference | null,
    },
    hairTypeFamily
  );

  return NextResponse.json({ posts: matching });
}
