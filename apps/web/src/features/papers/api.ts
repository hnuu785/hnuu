import type { Changes, Paper, PublicPaper, Session } from "./model";

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`Paper Read 요청 실패 (HTTP ${status})`);
    this.name = "ApiError";
  }
}

async function request(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("X-Paper-Request", "1");
  const response = await fetch(`/api${path}`, {
    ...init,
    headers,
    mode: "same-origin",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(path.includes("/papers/") ? 5 * 60_000 : 60_000),
  });
  if (!response.ok) throw new ApiError(response.status);
  return response;
}

const paperPath = (id: string) => `/papers/${encodeURIComponent(id)}`;

export const api = {
  async published(): Promise<PublicPaper[]> {
    return (await request("/public/papers", { credentials: "omit" })).json();
  },
  async publishedFile(id: string): Promise<Blob> {
    return (await request(`/public${paperPath(id)}`, { credentials: "omit" })).blob();
  },
  async session(): Promise<Session | null> {
    const response = await request("/session");
    const data: Session | { authenticated: false } = await response.json();
    return data.authenticated ? data : null;
  },
  async login(password: string): Promise<Session> {
    const response = await request("/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    return response.json();
  },
  async logout(): Promise<void> {
    await request("/session", { method: "DELETE" });
  },
  async list(): Promise<Paper[]> {
    return (await request("/papers")).json();
  },
  async original(id: string): Promise<Blob> {
    return (await request(paperPath(id))).blob();
  },
  async changes(id: string): Promise<Changes & { version: number }> {
    const response = await request(`${paperPath(id)}/changes`);
    const mode = response.headers.get("X-Paper-Mode");
    const version = response.headers.get("X-Paper-Version");
    if ((mode !== "append" && mode !== "full") || !version || !/^\d+$/.test(version)) {
      throw new ApiError(502);
    }
    return { mode, version: Number(version), bytes: await response.blob() };
  },
  async create(paper: Paper, bytes: Blob): Promise<Paper> {
    const response = await request(paperPath(paper.id), {
      method: "PUT",
      headers: {
        "Content-Type": "application/pdf",
        "X-Paper-Name": encodeURIComponent(paper.name),
        "If-Match": "0",
      },
      body: bytes,
    });
    return response.json();
  },
  async save(paper: Paper, changes: Changes): Promise<Paper> {
    const response = await request(`${paperPath(paper.id)}/changes`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-Paper-Mode": changes.mode,
        "If-Match": String(paper.version),
      },
      body: changes.bytes,
    });
    return response.json();
  },
  async remove(paper: Paper): Promise<void> {
    await request(paperPath(paper.id), {
      method: "DELETE",
      headers: { "If-Match": String(paper.version) },
    });
  },
};
