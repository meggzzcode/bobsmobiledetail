/**
 * Booking photos: the limits shared by the form and the Worker, and the JPEG check the Worker runs.
 * The browser already re-encodes every photo through a canvas; the Worker strips metadata again so a
 * location can never be stored, whatever sent the bytes.
 */
export const MAX_PHOTOS = 4;
/** Largest stored photo (after compression). */
export const MAX_PHOTO_BYTES = 300 * 1024;
/** How long an upload link (and photos not yet sent with a request) lasts. */
export const PHOTO_SESSION_SECONDS = 60 * 60;
export const PHOTO_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/**
 * A JPEG without its metadata segments (APP1 to APP15 except the APP2 colour profile, and comments), so
 * no EXIF or GPS data remains. Returns null when the bytes are not a well-formed JPEG.
 */
export function stripJpegMetadata(b: Uint8Array): Uint8Array | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  if (b[b.length - 2] !== 0xff || b[b.length - 1] !== 0xd9) return null;
  const keep: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1]!;
    if (marker === 0xda) {
      // Start of scan: the rest is image data.
      keep.push(b.subarray(i));
      const out = new Uint8Array(keep.reduce((n, p) => n + p.length, 0));
      let at = 0;
      for (const p of keep) {
        out.set(p, at);
        at += p.length;
      }
      return out;
    }
    const len = (b[i + 2]! << 8) | b[i + 3]!;
    if (len < 2 || i + 2 + len > b.length) return null;
    const metadata = (marker >= 0xe1 && marker <= 0xef && marker !== 0xe2) || marker === 0xfe;
    if (!metadata) keep.push(b.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  return null;
}
