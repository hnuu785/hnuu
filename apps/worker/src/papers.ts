import { remainingBytes } from "../../../packages/papers/limits";
import { Folders } from "./folders";
import { hex, HttpError, json, privateHeaders, readBody } from "./http";

const blockSize = 512 * 1024;
const columns = "id, name, size, updatedAt, version";
const publicColumns = "id, name, updatedAt, changesSize + CASE WHEN mode = 'append' THEN size ELSE 0 END AS size";
const shelfFields = `folderId, uploadedAt, uploadOrder, pinned
  FROM papers JOIN paper_shelf ON paper_shelf.paper = papers.id
  LEFT JOIN paper_locations ON paper_locations.paper = papers.id`;

function shelfRecord(row: Record<string, SqlStorageValue>) {
  return { ...row, pinned: row.pinned === 1 };
}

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
  private folders: Folders;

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
      CREATE TABLE IF NOT EXISTS paper_shelf (
        uploadOrder INTEGER PRIMARY KEY,
        paper TEXT NOT NULL UNIQUE REFERENCES papers(id) ON DELETE CASCADE,
        uploadedAt INTEGER,
        pinned INTEGER NOT NULL DEFAULT 0
      );
      -- Existing PDFs were inserted once and updated in place. Capture that
      -- sequence before future edits. Only unedited originals retain their date.
      INSERT INTO paper_shelf (paper, uploadedAt)
        SELECT id, CASE WHEN version = 1 THEN updatedAt END
        FROM papers WHERE NOT EXISTS (SELECT 1 FROM paper_shelf WHERE paper = papers.id)
        ORDER BY papers.rowid;
      CREATE TABLE IF NOT EXISTS upload_blocks (
        upload TEXT NOT NULL, position INTEGER NOT NULL, data BLOB NOT NULL,
        PRIMARY KEY (upload, position)
      );
      -- A cold start cannot have any uploads still in progress.
      DELETE FROM upload_blocks;
    `);
    this.folders = new Folders(storage);
  }

  private library(fields: string) {
    return json(this.storage.transactionSync(() => ({
      folders: this.folders.list(),
      papers: this.sql.exec(`SELECT ${fields}, ${shelfFields} ORDER BY pinned DESC, uploadOrder DESC`)
        .toArray().map(shelfRecord),
    })));
  }

  readPublic(path: string) {
    if (path === "/api/public/library") return this.library(publicColumns);
    if (path === "/api/public/papers") {
      return json(this.sql.exec(`SELECT ${publicColumns} FROM papers ORDER BY updatedAt DESC, id`).toArray());
    }
    const route = /^\/api\/public\/papers\/([0-9a-f]{64})$/.exec(path);
    const paper = route && this.lookup(route[1]);
    if (!paper) throw new HttpError(404, "not_found");
    return this.read(paper, "public");
  }

  async handle(request: Request, path: string) {
    if (path === "/api/library" && request.method === "GET") return this.library(columns);
    if (path.startsWith("/api/folders")) return this.folders.handle(request, path);
    if (path === "/api/papers" && request.method === "GET") {
      return json(this.sql.exec(`SELECT ${columns} FROM papers ORDER BY updatedAt DESC`).toArray());
    }
    const pin = /^\/api\/papers\/([0-9a-f]{64})\/pin$/.exec(path);
    if (pin) return this.setPin(request, pin[1]);
    const route = /^\/api\/papers\/([0-9a-f]{64})(\/changes)?$/.exec(path);
    if (!route) throw new HttpError(404, "not_found");
    const [, id, changes] = route;
    if (request.method === "PUT") return this.write(request, id, !!changes);
    if (!changes && request.method === "PATCH") return this.folders.movePaper(request, id);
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

  private async setPin(request: Request, id: string) {
    if (request.method !== "PUT") throw new HttpError(405, "method_not_allowed");
    const data = await readBody(request, 256);
    let pinned: unknown;
    try {
      pinned = JSON.parse(new TextDecoder().decode(data))?.pinned;
    } catch {
      throw new HttpError(400, "invalid_json");
    }
    if (typeof pinned !== "boolean") throw new HttpError(400, "invalid_pin");
    if (!this.lookup(id)) throw new HttpError(404, "not_found");
    // Pinning is independent of the PDF revision and annotation save time.
    this.sql.exec("UPDATE paper_shelf SET pinned = ? WHERE paper = ?", Number(pinned), id);
    return json({ pinned });
  }

  // Keep only one block in memory. Incomplete uploads are never visible to readers.
  private async stage(request: Request, upload: string, limit: number, full: boolean, originalId?: string) {
    const length = request.headers.get("Content-Length");
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) {
      throw new HttpError(413, "too_large");
    }
    const reader = request.body?.getReader({ mode: "byob" });
    const digest = originalId ? new crypto.DigestStream("SHA-256") : null;
    const writer = digest?.getWriter();
    let size = 0;
    try {
      while (reader) {
        const { done, value } = await reader.readAtLeast(blockSize, new Uint8Array(blockSize));
        if (done) break;
        if (size + value.byteLength > limit) throw new HttpError(413, "too_large");
        if (full && !size && !new TextDecoder().decode(value.subarray(0, 1024)).includes("%PDF-")) {
          throw new HttpError(400, "invalid_pdf");
        }
        if (writer) await writer.write(value);
        this.sql.exec("INSERT INTO upload_blocks VALUES (?, ?, ?)", upload, size,
          value.byteLength === value.buffer.byteLength ? value.buffer : value.slice().buffer);
        size += value.byteLength;
      }
    } finally {
      reader?.releaseLock();
      await writer?.close();
    }
    if (full && !size) throw new HttpError(400, "invalid_pdf");
    if (length !== null && size !== Number(length)) throw new HttpError(400, "incomplete_upload");
    if (digest && hex(await digest.digest) !== originalId) throw new HttpError(400, "invalid_id");
    return size;
  }

  private async write(request: Request, id: string, changes: boolean) {
    const name = changes ? null : paperName(request);
    const mode = changes ? request.headers.get("X-Paper-Mode") : "full";
    if (mode !== "full" && mode !== "append") throw new HttpError(400, "invalid_mode");
    const expected = request.headers.get("If-Match");
    const checkVersion = () => {
      const paper = this.lookup(id);
      if (changes && !paper) throw new HttpError(404, "not_found");
      if ((!changes && paper) || String(paper?.version ?? 0) !== expected) throw new HttpError(409, "conflict");
      return paper;
    };
    const limit = remainingBytes(mode, checkVersion()?.size ?? 0);
    const upload = crypto.randomUUID();
    try {
      const size = await this.stage(request, upload, limit, mode === "full", changes ? undefined : id);
      return json(this.storage.transactionSync(() => {
        // Another editor may have saved while the request was streaming.
        const paper = checkVersion();
        const revision = paper ? paper.version + 1 : 0;
        if (!paper) {
          const uploadedAt = Date.now();
          this.sql.exec("INSERT INTO papers (id, name, size, updatedAt) VALUES (?, ?, ?, ?)",
            id, name, size, uploadedAt);
          this.sql.exec("INSERT INTO paper_shelf (paper, uploadedAt) VALUES (?, ?)", id, uploadedAt);
          this.folders.placeUpload(id, request.headers.get("X-Paper-Folder"));
        } else {
          this.sql.exec("DELETE FROM blocks WHERE paper = ? AND revision > 0", id);
          this.sql.exec("UPDATE papers SET version = ?, mode = ?, changesSize = ?, updatedAt = ? WHERE id = ?",
            revision, mode, size, Date.now(), id);
        }
        this.sql.exec(`INSERT INTO blocks (paper, revision, position, data)
          SELECT ?, ?, position, data FROM upload_blocks WHERE upload = ?`, id, revision, upload);
        return shelfRecord(this.sql.exec(`SELECT ${columns}, ${shelfFields} WHERE id = ?`, id).one());
      }));
    } finally {
      this.sql.exec("DELETE FROM upload_blocks WHERE upload = ?", upload);
    }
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
