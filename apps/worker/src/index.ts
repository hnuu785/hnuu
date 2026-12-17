import { DurableObject } from "cloudflare:workers";
import { Sessions } from "./auth";
import { checkOrigin, HttpError, json } from "./http";
import { Papers } from "./papers";

type Env = {
  ASSETS: Fetcher;
  LIBRARY: DurableObjectNamespace<PaperLibrary>;
  PAPER_PASSWORD: string;
};

export class PaperLibrary extends DurableObject<Env> {
  private sessions = new Sessions(this.ctx.storage.sql, this.env.PAPER_PASSWORD);
  private papers = new Papers(this.ctx.storage);

  async fetch(request: Request): Promise<Response> {
    try {
      if (!this.env.PAPER_PASSWORD) throw new HttpError(503, "not_configured");
      const url = new URL(request.url);
      const path = url.pathname.replace(/\/$/, "");
      const publicRoute = path.startsWith("/api/public/");
      if (publicRoute && request.method !== "GET") throw new HttpError(405, "method_not_allowed");
      checkOrigin(request, url);
      if (publicRoute) return this.papers.readPublic(path);
      if (path === "/api/session") return await this.sessions.handle(request);
      if (!await this.sessions.authorized(request)) throw new HttpError(401, "unauthorized");
      return await this.papers.handle(request, path);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      return json({ error: "storage_error" }, 500);
    }
  }
}

export default {
  async fetch(request, env) {
    if (!new URL(request.url).pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    try {
      return await env.LIBRARY.getByName("private").fetch(request);
    } catch {
      return json({ error: "unavailable" }, 503);
    }
  },
} satisfies ExportedHandler<Env>;
