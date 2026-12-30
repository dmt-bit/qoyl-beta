import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export const BOOTH_BUCKET = "booth-photos";

/** Short-lived link to a private booth photo. Null when there is no photo or it expired. */
export async function signedPhotoUrl(path: string | null, seconds = 3600): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await getSupabaseAdmin().storage.from(BOOTH_BUCKET).createSignedUrl(path, seconds);
  if (error) return null;
  return data?.signedUrl ?? null;
}

/**
 * Deletes photos for every guest whose time is up. Photos live 24 hours from
 * the moment the session is made. Returns how many people were cleaned up.
 * Called by the daily cron and, cheaply, by new sessions (a busy event
 * sweeps itself more often than the cron does).
 */
export async function sweepExpiredPhotos(limit = 200): Promise<number> {
  const admin = getSupabaseAdmin();
  const { data: due, error } = await admin
    .from("booth_guests")
    .select("id, photo_path, tryon_path")
    .is("photos_deleted_at", null)
    .lte("photos_expire_at", new Date().toISOString())
    .limit(limit);
  if (error || !due || due.length === 0) return 0;

  const paths = due.flatMap((g) => [g.photo_path, g.tryon_path]).filter((p): p is string => Boolean(p));
  if (paths.length > 0) {
    const { error: rmError } = await admin.storage.from(BOOTH_BUCKET).remove(paths);
    if (rmError) {
      console.error("[booth] photo removal failed, will retry:", rmError.message);
      return 0;
    }
  }
  await admin
    .from("booth_guests")
    .update({ photo_path: null, tryon_path: null, photos_deleted_at: new Date().toISOString() })
    .in("id", due.map((g) => g.id));
  return due.length;
}
