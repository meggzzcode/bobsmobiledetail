/**
 * Where the toolkit pack comes from.
 * - Demo: the bundled FICTIONAL sample pack.
 * - Live / staging: GET /api/owner/toolkit (owner-only, no-store; Worker endpoint added by the lead).
 * The real pack is never part of the public JS bundle.
 */
import { useCallback, useEffect, useState } from "react";
import { API_BASE } from "@/config/runtime";
import { DEMO_MODE } from "@/config/demo";
import { SAMPLE_PACK } from "./sample-pack";
import { toolkitPackSchema, type ToolkitPack } from "./types";

export const TOOLKIT_ENDPOINT = "/api/owner/toolkit";

export type ToolkitLoadErrorKind = "auth" | "network" | "invalid";
export class ToolkitLoadError extends Error {
  constructor(
    readonly kind: ToolkitLoadErrorKind,
    message: string,
  ) {
    super(message);
  }
}

export interface LoadOptions {
  demo?: boolean;
  fetchImpl?: typeof fetch;
  base?: string;
}

export async function loadToolkitPack(opts: LoadOptions = {}): Promise<ToolkitPack> {
  if (opts.demo ?? DEMO_MODE) return SAMPLE_PACK;
  const doFetch = opts.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(`${opts.base ?? API_BASE}${TOOLKIT_ENDPOINT}`, {
      credentials: "include",
      cache: "no-store",
      redirect: "manual",
      headers: { accept: "application/json" },
    });
  } catch {
    throw new ToolkitLoadError("network", "Could not reach the server.");
  }
  if (res.type === "opaqueredirect" || res.status === 401 || res.status === 403)
    throw new ToolkitLoadError("auth", "Sign-in needed.");
  if (!res.ok) throw new ToolkitLoadError("network", `Server returned ${res.status}.`);
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new ToolkitLoadError("invalid", "The toolkit data was not readable.");
  }
  const parsed = toolkitPackSchema.safeParse(json);
  if (!parsed.success) throw new ToolkitLoadError("invalid", "The toolkit data is out of date.");
  return parsed.data;
}

export type PackState =
  | { state: "loading" }
  | { state: "ready"; pack: ToolkitPack }
  | { state: "error"; kind: ToolkitLoadErrorKind };

/** In-memory only: the pack is never written to browser storage. */
export function useToolkitPack(): PackState & { retry: () => void } {
  const [s, setS] = useState<PackState>({ state: "loading" });
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    setS({ state: "loading" });
    loadToolkitPack().then(
      (pack) => alive && setS({ state: "ready", pack }),
      (e: unknown) =>
        alive && setS({ state: "error", kind: e instanceof ToolkitLoadError ? e.kind : "network" }),
    );
    return () => {
      alive = false;
    };
  }, [n]);
  const retry = useCallback(() => setN((x) => x + 1), []);
  return { ...s, retry };
}
