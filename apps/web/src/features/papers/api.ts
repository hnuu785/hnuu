import type { Changes, Folder, FolderId, FolderSnapshot, Listing, Paper, PublicPaper, Session } from "./model";

export class ApiError extends Error {
  constructor(readonly status: number, readonly code?: string) {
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
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, body?.error);
  }
  return response;
}

const paperPath = (id: string) => `/papers/${encodeURIComponent(id)}`;
const folderPath = (id: string) => `/folders/${encodeURIComponent(id)}`;

function mutate(path: string, method: "POST" | "PATCH" | "PUT" | "DELETE", body: unknown) {
  return request(path, {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

export const api = {
  async published(): Promise<Listing<PublicPaper>> {
    return (await request("/public/library", { credentials: "omit" })).json();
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
  async list(): Promise<Listing<Paper>> {
    return (await request("/library")).json();
  },
  async createFolder(name: string, parentId: FolderId): Promise<Folder> {
    return (await mutate("/folders", "POST", { name, parentId })).json();
  },
  async renameFolder(id: string, name: string) {
    await mutate(folderPath(id), "PATCH", { name });
  },
  async move(item: Folder | PublicPaper, destination: FolderId) {
    if ("parentId" in item) await mutate(folderPath(item.id), "PATCH", { parentId: destination });
    else await mutate(paperPath(item.id), "PATCH", { folderId: destination });
  },
  async removeFolder(id: string, snapshot: FolderSnapshot) {
    await mutate(folderPath(id), "DELETE", { confirm: true, ...snapshot });
  },
  async setPin(id: string, pinned: boolean) {
    await mutate(`${paperPath(id)}/pin`, "PUT", { pinned });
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
        ...(paper.folderId && { "X-Paper-Folder": paper.folderId }),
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
