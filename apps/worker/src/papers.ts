import { hex, HttpError, json, privateHeaders, readBody } from "./http";

const uploadLimit = 32 * 1024 * 1024;
const blockSize = 512 * 1024;
const columns = "id, name, size, updatedAt, version";
type Paper = {
  id: string;
  name: string;
  size: number;
  updatedAt: number;
  version: number;
  mode: "append" | "full";
  changesSize: number;
};

function paperName(request: Request) {
  let name: string;
  try {
    name = decodeURIComponent(request.headers.get("X-Paper-Name") ?? "").trim();
  } catch {
    throw new HttpError(400, "invalid_name");
  }
  if (!name || name.length > 512 || /[/\\]/.test(name) || Array.from(name).some(c => c.charCodeAt(0) < 32)) {
    throw new HttpError(400, "invalid_name");
  }
  return name;
}

export class Papers {
  private sql: SqlStorage;

  constructor(private storage: DurableObjectStorage) {
    this.sql = storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS papers (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, size INTEGER NOT NULL,
        updatedAt INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 1,
        mode TEXT NOT NULL DEFAULT 'append', changesSize INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS blocks (
        paper TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
        revision INTEGER NOT NULL, position INTEGER NOT NULL, data BLOB NOT NULL,
        PRIMARY KEY (paper, revision, position)
      );
    `);
  }

  readPublic(path: string) {
    if (path === "/api/public/papers") {
      return json(this.sql.exec(`
        SELECT id, name, updatedAt,
          changesSize + CASE WHEN mode = 'append' THEN size ELSE 0 END AS size
        FROM papers ORDER BY updatedAt DESC, id
      `).toArray());
    }
    const route = /^\/api\/public\/papers\/([0-9a-f]{64})$/.exec(path);
    const paper = route && this.lookup(route[1]);
    if (!paper) throw new HttpError(404, "not_found");
    return this.read(paper, "public");
  }

  async handle(request: Request, path: string) {
    if (path === "/api/papers" && request.method === "GET") {
      return json(this.sql.exec(`SELECT ${columns} FROM papers ORDER BY updatedAt DESC`).toArray());
    }
    const route = /^\/api\/papers\/([0-9a-f]{64})(\/changes)?$/.exec(path);
    if (!route) throw new HttpError(404, "not_found");
    const [, id, changes] = route;
    if (request.method === "PUT") return this.write(request, id, !!changes);
    const paper = this.lookup(id);
    if (!paper) throw new HttpError(404, "not_found");
    if (request.method === "GET") return this.read(paper, changes ? "changes" : "original");
    if (!changes && request.method === "DELETE") {
      if (request.headers.get("If-Match") !== String(paper.version)) throw new HttpError(409, "conflict");
      this.sql.exec("DELETE FROM papers WHERE id = ?", id);
      return json({});
    }
    throw new HttpError(405, "method_not_allowed");
  }

  private lookup(id: string) {
    return this.sql.exec<Paper>("SELECT * FROM papers WHERE id = ?", id).toArray()[0];
  }

  private async write(request: Request, id: string, changes: boolean) {
    const name = changes ? null : paperName(request);
    const mode = changes ? request.headers.get("X-Paper-Mode") : "full";
    if (mode !== "full" && mode !== "append") throw new HttpError(400, "invalid_mode");
    const data = await readBody(request, uploadLimit);
    if (mode === "full" && !new TextDecoder().decode(data.subarray(0, 1024)).includes("%PDF-")) {
      throw new HttpError(400, "invalid_pdf");
    }
    if (!changes && hex(await crypto.subtle.digest("SHA-256", data)) !== id) {
      throw new HttpError(400, "invalid_id");
    }

    // Original bytes always occupy revision 0. Only one annotation revision is kept.
    const result = this.storage.transactionSync(() => {
      const paper = this.lookup(id);
      const expected = request.headers.get("If-Match");
      let revision = 0;
      if (!changes) {
        if (paper || expected !== "0") throw new HttpError(409, "conflict");
        this.sql.exec("INSERT INTO papers (id, name, size, updatedAt) VALUES (?, ?, ?, ?)",
          id, name, data.byteLength, Date.now());
      } else {
        if (!paper) throw new HttpError(404, "not_found");
        if (String(paper.version) !== expected) throw new HttpError(409, "conflict");
        revision = paper.version + 1;
        this.sql.exec("DELETE FROM blocks WHERE paper = ? AND revision > 0", id);
        this.sql.exec("UPDATE papers SET version = ?, mode = ?, changesSize = ?, updatedAt = ? WHERE id = ?",
          revision, mode, data.byteLength, Date.now(), id);
      }
      for (let offset = 0; offset < data.byteLength; offset += blockSize) {
        this.sql.exec("INSERT INTO blocks VALUES (?, ?, ?, ?)",
          id, revision, offset, data.slice(offset, offset + blockSize).buffer);
      }
      return this.sql.exec(`SELECT ${columns} FROM papers WHERE id = ?`, id).one();
    });
    return json(result);
  }

  private read(paper: Paper, view: "original" | "changes" | "public") {
    const parts: { revision: number; length: number }[] = [];
    if (view === "original" || (view === "public" && paper.mode === "append")) {
      parts.push({ revision: 0, length: paper.size });
    }
    if (view !== "original" && paper.changesSize > 0) {
      parts.push({ revision: paper.version, length: paper.changesSize });
    }
    const sql = this.sql;
    let offset = 0;
    // Stream one block per pull. A concurrent update must never splice two revisions.
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (!parts.length) return controller.close();
        const { revision, length } = parts[0];
        const block = sql.exec<{ data: ArrayBuffer }>(
          "SELECT data FROM blocks WHERE paper = ? AND revision = ? AND position = ?",
          paper.id, revision, offset,
        ).one();
        offset += block.data.byteLength;
        if (offset === length) {
          parts.shift();
          offset = 0;
        }
        controller.enqueue(new Uint8Array(block.data));
      },
    });
    return new Response(body, {
      headers: {
        ...privateHeaders,
        "Content-Disposition": "attachment",
        ...(view === "public" ? { "Content-Type": "application/pdf" } : {
          "Content-Type": "application/octet-stream",
          "X-Paper-Mode": view === "changes" ? paper.mode : "full",
          "X-Paper-Version": String(paper.version),
        }),
      },
    });
  }
}
