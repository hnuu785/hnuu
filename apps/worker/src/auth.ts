import { hex, HttpError, json, readBody } from "./http";

const sessionSeconds = 7 * 24 * 60 * 60;
const encoder = new TextEncoder();
const sha256 = (value: string) => crypto.subtle.digest("SHA-256", encoder.encode(value));

function sessionCookie(request: Request) {
  const secure = new URL(request.url).protocol === "https:";
  const name = secure ? "__Host-hnuu-session" : "hnuu-session";
  const raw = request.headers.get("Cookie")?.split(";").map(x => x.trim())
    .find(x => x.startsWith(name + "="))?.slice(name.length + 1);
  return {
    token: raw && /^[0-9a-f]{64}$/.test(raw) ? raw : null,
    set(value: string) {
      return { "Set-Cookie": `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${value ? sessionSeconds : 0}${secure ? "; Secure" : ""}` };
    },
  };
}

export class Sessions {
  constructor(private sql: SqlStorage, private password: string) {
    sql.exec(`
      CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS attempts (client TEXT PRIMARY KEY, failures INTEGER NOT NULL, expires INTEGER NOT NULL);
    `);
  }

  private async derive(label: string) {
    const key = await crypto.subtle.importKey("raw", encoder.encode(this.password),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return hex(await crypto.subtle.sign("HMAC", key, encoder.encode("hnuu/paper-read/v1/" + label)));
  }

  private async details() {
    const [libraryId, cacheKey] = await Promise.all([this.derive("library"), this.derive("local-cache")]);
    return { authenticated: true, libraryId, cacheKey };
  }

  async authorized(request: Request) {
    const { token } = sessionCookie(request);
    if (!token) return false;
    const hash = await this.derive("session/" + token);
    return this.sql.exec("SELECT 1 FROM sessions WHERE hash = ? AND expires > ?", hash, Date.now()).toArray().length > 0;
  }

  async handle(request: Request) {
    const cookie = sessionCookie(request);
    switch (request.method) {
      case "GET":
        return json(await this.authorized(request) ? await this.details() : { authenticated: false });
      case "POST":
        return this.login(request);
      case "DELETE":
        if (cookie.token) {
          this.sql.exec("DELETE FROM sessions WHERE hash = ?", await this.derive("session/" + cookie.token));
        }
        return json({}, 200, cookie.set(""));
      default:
        throw new HttpError(405, "method_not_allowed");
    }
  }

  private async login(request: Request) {
    const data = await readBody(request, 2048);
    let password: unknown;
    try {
      password = JSON.parse(new TextDecoder().decode(data))?.password;
    } catch {
      throw new HttpError(400, "invalid_json");
    }
    const client = await this.derive("client/" + (request.headers.get("CF-Connecting-IP") ?? "local"));
    const now = Date.now();
    this.sql.exec("DELETE FROM attempts WHERE expires <= ?", now);
    const attempts = this.sql.exec<{ failures: number }>("SELECT failures FROM attempts WHERE client = ?", client).toArray()[0];
    if (attempts?.failures >= 8) throw new HttpError(429, "too_many_requests");
    // Reserve an attempt before awaiting crypto so concurrent guesses count.
    this.sql.exec(`INSERT INTO attempts VALUES (?, 1, ?)
      ON CONFLICT(client) DO UPDATE SET failures = failures + 1`, client, now + 300_000);
    if (typeof password !== "string" || !crypto.subtle.timingSafeEqual(await sha256(password), await sha256(this.password))) {
      throw new HttpError(401, "invalid_password");
    }
    this.sql.exec("DELETE FROM attempts WHERE client = ?", client);
    this.sql.exec("DELETE FROM sessions WHERE expires <= ?", now);
    const token = hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
    const hash = await this.derive("session/" + token);
    this.sql.exec("INSERT INTO sessions VALUES (?, ?)", hash, now + sessionSeconds * 1000);
    return json(await this.details(), 200, sessionCookie(request).set(token));
  }
}
