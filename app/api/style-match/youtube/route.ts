import { NextResponse } from "next/server";
import { buildTutorialQuery, rankVideos } from "@/lib/tutorialRanking";
import { INSTALL_TYPE_OPTIONS, type InstallType } from "@/lib/installTypes";
import type { HairAdditionPreference } from "@/lib/hairAdditionPreference";

export type YouTubeVideoResult = {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
};

// Server-side proxy - YOUTUBE_API_KEY must never reach the browser
// bundle, so /style-match calls this route instead of the YouTube Data
// API directly.
export async function GET(request: Request) {
  console.log("[style-match/youtube] route hit");

  if (!process.env.YOUTUBE_API_KEY) {
    console.warn("[style-match/youtube] YOUTUBE_API_KEY is not set");
    return NextResponse.json({ videos: [] });
  }

  const { searchParams } = new URL(request.url);
  const styleName = searchParams.get("style_name");
  const curlType = searchParams.get("curl_type");
  const mode = searchParams.get("mode");
  const color = searchParams.get("color");
  // Set when a style_translations row exists for this style + the
  // viewer's hair family (see lib/styleTranslations.ts) - a query
  // tuned for that specific combination (e.g. "beach waves tutorial
  // straight fine hair curling iron") rather than the generic
  // style+curlType template below.
  const queryOverride = searchParams.get("query_override");
  const installParam = searchParams.get("install_type");
  const installType = INSTALL_TYPE_OPTIONS.some((o) => o.value === installParam) ? (installParam as InstallType) : null;
  const hairPreference = searchParams.get("hair_preference") as HairAdditionPreference | null;

  let query: string;
  if (mode === "color") {
    if (!color) {
      return NextResponse.json({ error: "color is required for mode=color." }, { status: 400 });
    }
    // Deep Match's Color tab - exact template from the spec.
    query = [color, "hair color tutorial", curlType, "natural hair"]
      .filter(Boolean)
      .join(" ");
  } else if (queryOverride) {
    query = queryOverride;
  } else {
    if (!styleName) {
      return NextResponse.json(
        { error: "style_name is required." },
        { status: 400 }
      );
    }
    // Style first, then what changes the technique (wig, sew-in, clip-ins...)
    // and the kind of hair being added.
    query = buildTutorialQuery({ styleName, installType, curlType, hairPreference });
  }

  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  url.searchParams.set("part", "snippet");
  url.searchParams.set("q", query);
  url.searchParams.set("type", "video");
  url.searchParams.set("maxResults", styleName && mode !== "color" ? "12" : "6");
  url.searchParams.set("key", process.env.YOUTUBE_API_KEY);

  try {
    const res = await fetch(url.toString());

    if (!res.ok) {
      const errorBody = await res.text();
      console.error("[style-match/youtube] YouTube API error:", res.status, errorBody);
      return NextResponse.json({ videos: [] });
    }

    const data = await res.json();
    const videos: YouTubeVideoResult[] = (data.items ?? [])
      .filter((item: { id?: { videoId?: string } }) => item.id?.videoId)
      .map((item: {
        id: { videoId: string };
        snippet: { title: string; channelTitle: string; thumbnails?: { medium?: { url: string }; default?: { url: string } } };
      }) => ({
        videoId: item.id.videoId,
        title: item.snippet.title,
        channelTitle: item.snippet.channelTitle,
        thumbnailUrl:
          item.snippet.thumbnails?.medium?.url ??
          item.snippet.thumbnails?.default?.url ??
          "",
      }));

    console.log("[style-match/youtube] found videos:", videos.length);
    // Put the video that fits this style and install first. Color searches
    // are left in YouTube's own order.
    if (mode !== "color" && styleName) {
      const ranked = rankVideos(videos, { styleName, installType, curlType, hairPreference });
      return NextResponse.json({ videos: ranked });
    }
    return NextResponse.json({ videos: videos.slice(0, 6) });
  } catch (err) {
    console.error("[style-match/youtube] Failed to reach YouTube API:", err);
    return NextResponse.json({ videos: [] });
  }
}
