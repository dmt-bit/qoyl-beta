import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

// Server-only. Counts hits per key in a fixed time window (supabase/
// create_booth_tables.sql). Fails OPEN: if the table or function is missing, or
// the database is unreachable, the request goes through and the problem is
// logged, so a missing migration can never take the site down.
export async function rateLimitOk(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  try {
    const { data, error } = await getSupabaseAdmin().rpc("rate_limit_hit", {
      p_key: key,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    if (error) {
      console.error("[rateLimit] check failed, allowing request:", error.message);
      return true;
    }
    return data === true;
  } catch (err) {
    console.error("[rateLimit] check threw, allowing request:", err);
    return true;
  }
}

/** Best-effort client address from the proxy headers Vercel sets. */
export function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "unknown";
}
