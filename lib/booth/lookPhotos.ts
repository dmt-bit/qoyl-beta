// Where the photobooth looks live: one photo per look in its natural color,
// and one per look in each of the 18 colors. Made once by
// scripts/booth-generate-looks.ts and kept in a public storage bucket (they are
// AI model photos of hairstyles, not guest photos).

export const LOOK_PHOTO_BUCKET = "booth-looks";

/** Bump this after regenerating the photos so kiosks and phones fetch the new ones. */
export const LOOK_PHOTO_VERSION = 1;

/** File name inside the bucket. A null color is the look in its natural color ("Keep my color"). */
export function lookPhotoPath(lookId: string, colorId: string | null): string {
  return colorId ? `looks/${lookId}-${colorId}.jpg` : `looks/${lookId}.jpg`;
}

/** Public link to a look photo. Works in the browser and on the server. */
export function lookPhotoUrl(lookId: string, colorId: string | null): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  return `${base}/storage/v1/object/public/${LOOK_PHOTO_BUCKET}/${lookPhotoPath(lookId, colorId)}?v=${LOOK_PHOTO_VERSION}`;
}
