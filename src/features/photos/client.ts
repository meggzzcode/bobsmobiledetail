/**
 * Booking photos in the browser: shrink them (which also drops location data), then send them to the
 * Worker. The demonstration keeps them in memory and sends nothing.
 */
import { DEMO_MODE } from "@/config/demo";
import { API_BASE } from "@/config/runtime";
import { MAX_PHOTO_BYTES, PHOTO_SESSION_SECONDS } from "@/shared/photo";

export interface PhotoApi {
  /** False in the demonstration: there is no server for a phone to send photos to. */
  phoneHandoff: boolean;
  session(turnstileToken: string): Promise<{ token: string; expiresIn: number } | null>;
  upload(token: string, data: string): Promise<{ id: string } | "expired" | "full" | "failed">;
  list(
    token: string,
    have: string[],
  ): Promise<{ id: string; data?: string }[] | "expired" | "failed">;
  remove(token: string, id: string): Promise<boolean>;
}

export function livePhotoApi(base: string, fetcher: typeof fetch = fetch): PhotoApi {
  const post = async (path: string, body: unknown) => {
    try {
      return await fetcher(`${base}/api/photos${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch {
      return null;
    }
  };
  const read = async <T>(r: Response): Promise<T | null> => {
    try {
      return (await r.json()) as T;
    } catch {
      return null;
    }
  };
  return {
    phoneHandoff: true,
    async session(turnstileToken) {
      const r = await post("/session", { turnstileToken });
      if (!r?.ok) return null;
      const b = await read<{ token?: string; expiresIn?: number }>(r);
      return b?.token && b.expiresIn ? { token: b.token, expiresIn: b.expiresIn } : null;
    },
    async upload(token, data) {
      const r = await post("", { token, data });
      if (r?.status === 404) return "expired";
      if (r?.status === 409) return "full";
      if (!r?.ok) return "failed";
      const b = await read<{ id?: string }>(r);
      return b?.id ? { id: b.id } : "failed";
    },
    async list(token, have) {
      const r = await post("/list", { token, have });
      if (r?.status === 404) return "expired";
      if (!r?.ok) return "failed";
      const b = await read<{ photos?: { id: string; data?: string }[] }>(r);
      return b?.photos ?? "failed";
    },
    async remove(token, id) {
      return !!(await post("/remove", { token, id }))?.ok;
    },
  };
}

export function demoPhotoApi(): PhotoApi {
  let n = 0;
  return {
    phoneHandoff: false,
    session: async () => ({ token: "demo", expiresIn: PHOTO_SESSION_SECONDS }),
    upload: async () => ({ id: `demo-${++n}` }),
    list: async (_t, have) => have.map((id) => ({ id })),
    remove: async () => true,
  };
}

export const photoApi: PhotoApi = DEMO_MODE ? demoPhotoApi() : livePhotoApi(API_BASE);

export const photoSrc = (data: string) => `data:image/jpeg;base64,${data}`;

/** Longest edge and JPEG quality tried in turn until the photo fits. */
const ATTEMPTS: [number, number][] = [
  [1600, 0.75],
  [1280, 0.7],
  [1024, 0.65],
  [800, 0.6],
];

/**
 * A smaller JPEG copy, as base64. Drawing to a canvas writes new image data, so the camera's metadata
 * (including location) is not carried over. Null when the file is not a picture this browser can read.
 */
export async function compressPhoto(file: File): Promise<string | null> {
  if (!file.type.startsWith("image/")) return null;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    for (const [edge, quality] of ATTEMPTS) {
      const scale = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", quality).split(",")[1] ?? "";
      if (data && (data.length * 3) / 4 <= MAX_PHOTO_BYTES) return data;
    }
    return null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
