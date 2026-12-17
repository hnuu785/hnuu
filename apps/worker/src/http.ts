export const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
};

export function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { ...privateHeaders, ...headers } });
}

export class HttpError extends Error {
  constructor(readonly status: number, code: string) {
    super(code);
  }
}

export function checkOrigin(request: Request, url: URL) {
  const local = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
  if (!local && url.protocol !== "https:") throw new HttpError(403, "https_required");

  const origin = request.headers.get("Origin");
  const proxied = local && url.port === "8787" &&
    (origin === "http://localhost:3000" || origin === "http://127.0.0.1:3000");
  if ((origin && origin !== url.origin && !proxied) || request.headers.get("Sec-Fetch-Site") === "cross-site") {
    throw new HttpError(403, "forbidden");
  }
  if (request.method !== "GET" && (!origin || request.headers.get("X-Paper-Request") !== "1")) {
    throw new HttpError(403, "forbidden");
  }
}

// Bound streamed requests even when a proxy removes Content-Length.
export async function readBody(request: Request, limit: number) {
  if (!request.body) return new Uint8Array();
  const length = Number(request.headers.get("Content-Length") ?? limit);
  if (!Number.isSafeInteger(length) || length < 0 || length > limit) {
    throw new HttpError(413, "too_large");
  }
  const data = new Uint8Array(length);
  let offset = 0;
  for await (const chunk of request.body) {
    if (offset + chunk.byteLength > length) throw new HttpError(413, "too_large");
    data.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return data.subarray(0, offset);
}

export function hex(buffer: ArrayBuffer) {
  return Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, "0")).join("");
}
