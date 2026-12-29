import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_PHOTOS } from "@/shared/photo";
import { compressPhoto, photoApi, photoSrc, type PhotoApi } from "./client";

export interface Photo {
  id: string;
  src: string;
}

export interface PhotoOptions {
  api?: PhotoApi;
  compress?: (file: File) => Promise<string | null>;
  /** A spam-check token for starting a session; null while the check is still running. */
  takeToken?: () => string | null;
  /** The phone page arrives with the session the computer started. */
  initialToken?: string;
}

export const PHOTO_MESSAGES = {
  wait: "One moment, the spam check is still loading. Please try again.",
  failed: "That photo didn't upload. Please try again.",
  unreadable: "That file couldn't be read as a photo.",
  full: `You can add up to ${MAX_PHOTOS} photos.`,
  expired: "Your photos timed out and were removed. Please add them again.",
  session: "Photos can't be added right now. You can still send your request.",
};

/** The photos of one request. Held in memory only, like the rest of the form. */
export function usePhotos({
  api = photoApi,
  compress = compressPhoto,
  takeToken = () => "",
  initialToken = "",
}: PhotoOptions = {}) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [token, setToken] = useState(initialToken);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const tokenRef = useRef(initialToken);
  const list = useRef<Photo[]>([]);
  const timer = useRef<number | undefined>(undefined);
  const starting = useRef<Promise<string | null> | null>(null);

  const update = useCallback((next: Photo[]) => {
    list.current = next;
    setPhotos(next);
  }, []);
  const reset = useCallback(
    (why = "") => {
      window.clearTimeout(timer.current);
      tokenRef.current = "";
      setToken("");
      update([]);
      setMessage(why);
    },
    [update],
  );
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!initialToken) return;
    tokenRef.current = initialToken;
    setToken(initialToken);
  }, [initialToken]);

  const start = useCallback((): Promise<string | null> => {
    if (tokenRef.current) return Promise.resolve(tokenRef.current);
    if (starting.current) return starting.current;
    const check = takeToken();
    if (check === null) {
      setMessage(PHOTO_MESSAGES.wait);
      return Promise.resolve(null);
    }
    starting.current = api.session(check).then((s) => {
      starting.current = null;
      if (!s) {
        setMessage(PHOTO_MESSAGES.session);
        return null;
      }
      tokenRef.current = s.token;
      setToken(s.token);
      // A little early, so a request is never sent with photos the server has already dropped.
      timer.current = window.setTimeout(
        () => reset(PHOTO_MESSAGES.expired),
        Math.max(0, s.expiresIn - 60) * 1000,
      );
      return s.token;
    });
    return starting.current;
  }, [api, takeToken, reset]);

  const add = useCallback(
    async (files: File[]) => {
      if (!files.length) return;
      setBusy(true);
      setMessage("");
      try {
        const session = await start();
        if (!session) return;
        for (const file of files) {
          if (list.current.length >= MAX_PHOTOS) {
            setMessage(PHOTO_MESSAGES.full);
            break;
          }
          const data = await compress(file);
          if (!data) {
            setMessage(PHOTO_MESSAGES.unreadable);
            continue;
          }
          const r = await api.upload(session, data);
          if (r === "expired") return reset(PHOTO_MESSAGES.expired);
          if (r === "full") {
            setMessage(PHOTO_MESSAGES.full);
            break;
          }
          if (r === "failed") {
            setMessage(PHOTO_MESSAGES.failed);
            continue;
          }
          if (!list.current.some((p) => p.id === r.id))
            update([...list.current, { id: r.id, src: photoSrc(data) }]);
        }
      } finally {
        setBusy(false);
      }
    },
    [api, compress, start, reset, update],
  );

  const remove = useCallback(
    async (id: string) => {
      if (!(await api.remove(tokenRef.current, id))) {
        setMessage("That photo couldn't be removed. Please try again.");
        return;
      }
      setMessage("");
      update(list.current.filter((p) => p.id !== id));
    },
    [api, update],
  );

  /** Brings in photos that arrived from the other device. */
  const sync = useCallback(async () => {
    const session = tokenRef.current;
    if (!session) return;
    const r = await api.list(
      session,
      list.current.map((p) => p.id),
    );
    if (session !== tokenRef.current || r === "failed") return;
    if (r === "expired") return reset(PHOTO_MESSAGES.expired);
    const have = new Map(list.current.map((p) => [p.id, p]));
    update(
      r.flatMap((x) => {
        const p = have.get(x.id) ?? (x.data ? { id: x.id, src: photoSrc(x.data) } : null);
        return p ? [p] : [];
      }),
    );
  }, [api, reset, update]);

  return {
    photos,
    token,
    busy,
    message,
    add,
    remove,
    start,
    sync,
    reset,
    phoneHandoff: api.phoneHandoff,
  };
}

export type PhotoState = ReturnType<typeof usePhotos>;
