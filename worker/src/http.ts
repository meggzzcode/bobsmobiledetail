const SECURITY_HEADERS: Record<string, string> = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...SECURITY_HEADERS, ...extra } });
}

/** Safe, generic error body: never echoes input, stack traces or internal details. */
export function fail(
  status: number,
  code: string,
  message: string,
  extra: Record<string, string> = {},
): Response {
  return json({ ok: false, error: { code, message } }, status, extra);
}

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Reads a JSON body with a hard byte cap (Content-Length is advisory, so the stream is counted). */
export async function readJson(req: Request, maxBytes: number): Promise<unknown> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > maxBytes) throw new HttpError(413, "too_large", "Request is too large.");
  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json"))
    throw new HttpError(415, "bad_type", "Expected JSON.");
  const reader = req.body?.getReader();
  if (!reader) throw new HttpError(400, "empty", "Empty request.");
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new HttpError(413, "too_large", "Request is too large.");
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    buf.set(c, off);
    off += c.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(buf));
  } catch {
    throw new HttpError(400, "bad_json", "Malformed JSON.");
  }
}

/** Same-origin check for browser requests. Missing Origin is rejected for state-changing calls. */
export function originAllowed(req: Request, allowed: string): boolean {
  const origin = req.headers.get("origin");
  return !!origin && origin === allowed;
}
