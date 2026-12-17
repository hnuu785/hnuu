import { HttpError, json, readBody } from "./http";

type Folder = { id: string; name: string; parentId: string | null };
type LocatedPaper = { id: string; folderId: string; version: number };
type Fields = Record<string, unknown>;

const subtree = `
  WITH RECURSIVE branch(id) AS (
    SELECT id FROM folders WHERE id = ?
    UNION
    SELECT f.id FROM folders f JOIN branch b ON f.parentId = b.id
  )
`;

function isObject(value: unknown): value is Fields {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

async function fields(request: Request, deleting = false): Promise<Fields> {
  const bytes = await readBody(request, deleting ? 2 * 1024 * 1024 : 2048);
  try {
    const data: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (isObject(data)) return data;
  } catch {
    // An absent or malformed body must never authorize a recursive delete.
  }
  throw new HttpError(400, deleting ? "confirmation_required" : "invalid_json");
}

function folderName(value: unknown) {
  if (typeof value !== "string" || /[\p{Cc}\p{Cs}/\\]/u.test(value)) throw new HttpError(400, "invalid_name");
  const name = value.trim().normalize("NFC");
  if (!name || name === "." || name === ".." || [...name].length > 80) throw new HttpError(400, "invalid_name");
  return name;
}

// Compare by ID so order is irrelevant and the same item cannot be confirmed twice.
function matches(rows: (Folder | LocatedPaper)[], confirmed: Fields[]) {
  if (rows.length !== confirmed.length) return false;
  const byId = new Map(rows.map(row => [row.id, row]));
  for (const item of confirmed) {
    const row = byId.get(item.id as string);
    if (!row || Object.entries(row).some(([key, value]) => item[key] !== value)) return false;
    byId.delete(row.id);
  }
  return true;
}

export class Folders {
  private sql: SqlStorage;

  constructor(private storage: DurableObjectStorage) {
    this.sql = storage.sql;
    // An absent location means root. Existing paper records need no migration.
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS folders (
        id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE,
        parentId TEXT REFERENCES folders(id), UNIQUE (parentId, name)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS folder_root_names ON folders(name) WHERE parentId IS NULL;
      CREATE TABLE IF NOT EXISTS paper_locations (
        paper TEXT PRIMARY KEY REFERENCES papers(id) ON DELETE CASCADE,
        folderId TEXT NOT NULL REFERENCES folders(id)
      );
      CREATE INDEX IF NOT EXISTS papers_by_folder ON paper_locations(folderId);
    `);
  }

  list() {
    return this.sql.exec<Folder>("SELECT id, name, parentId FROM folders ORDER BY name, id").toArray();
  }

  private find(id: string): Folder | undefined {
    return this.sql.exec<Folder>("SELECT id, name, parentId FROM folders WHERE id = ?", id).toArray()[0];
  }

  private destination(value: unknown) {
    if (value === null) return null;
    if (typeof value !== "string") throw new HttpError(400, "invalid_move");
    if (!this.find(value)) throw new HttpError(404, "not_found");
    return value;
  }

  private save(data: Fields, current?: Folder) {
    const id = current?.id ?? crypto.randomUUID();
    const name = current && !("name" in data) ? current.name : folderName(data.name);
    const parentId = "parentId" in data ? this.destination(data.parentId) : current?.parentId ?? null;
    if (current && !("name" in data || "parentId" in data)) throw new HttpError(400, "invalid_move");
    if (current && parentId && this.sql.exec(
      subtree + "SELECT 1 FROM branch WHERE id = ?", id, parentId,
    ).toArray().length) {
      throw new HttpError(400, "invalid_move");
    }
    if (this.sql.exec("SELECT 1 FROM folders WHERE parentId IS ? AND name = ? AND id <> ?",
      parentId, name, id).toArray().length) throw new HttpError(409, "duplicate_name");
    this.sql.exec(`INSERT INTO folders (id, name, parentId) VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, parentId = excluded.parentId`, id, name, parentId);
    return { id, name, parentId };
  }

  private remove(id: string, data: Fields) {
    const { confirm, folders, papers } = data;
    if (confirm !== true ||
      !Array.isArray(folders) || !folders.every(f => isObject(f) && typeof f.id === "string" &&
        typeof f.name === "string" && (typeof f.parentId === "string" || f.parentId === null)) ||
      !Array.isArray(papers) || !papers.every(p => isObject(p) && typeof p.id === "string" &&
        typeof p.folderId === "string" && Number.isSafeInteger(p.version))) {
      throw new HttpError(400, "confirmation_required");
    }
    const branch = this.sql.exec<Folder>(subtree +
      "SELECT id, name, parentId FROM folders WHERE id IN branch", id).toArray();
    const contents = this.sql.exec<LocatedPaper>(subtree + `
      SELECT id, folderId, version FROM papers JOIN paper_locations ON paper = id
      WHERE folderId IN branch`, id).toArray();
    if (!matches(branch, folders) || !matches(contents, papers)) throw new HttpError(409, "folder_changed");

    // The confirmed snapshot and both deletes share one synchronous transaction.
    // Removing papers cascades to their PDF blocks and location records.
    this.sql.exec(subtree + `DELETE FROM papers WHERE id IN (
      SELECT paper FROM paper_locations WHERE folderId IN branch
    )`, id);
    this.sql.exec(subtree + "DELETE FROM folders WHERE id IN branch", id);
    return {};
  }

  async handle(request: Request, path: string) {
    const route = /^\/api\/folders(?:\/([0-9a-f-]{36}))?$/.exec(path);
    if (!route) throw new HttpError(404, "not_found");
    const id = route[1];
    const deleting = request.method === "DELETE";
    if (id ? !deleting && request.method !== "PATCH" : request.method !== "POST") {
      throw new HttpError(405, "method_not_allowed");
    }
    const data = await fields(request, deleting);
    return json(this.storage.transactionSync(() => {
      if (!id) return this.save(data);
      const current = this.find(id);
      if (!current) throw new HttpError(404, "not_found");
      return deleting ? this.remove(id, data) : this.save(data, current);
    }));
  }

  placeUpload(id: string, folderId: string | null) {
    // If the destination disappeared while uploading, keep the new paper at root.
    if (folderId && this.find(folderId)) {
      this.sql.exec("INSERT INTO paper_locations (paper, folderId) VALUES (?, ?)", id, folderId);
    }
  }

  async movePaper(request: Request, id: string) {
    const data = await fields(request);
    return json(this.storage.transactionSync(() => {
      if (!this.sql.exec("SELECT 1 FROM papers WHERE id = ?", id).toArray().length) {
        throw new HttpError(404, "not_found");
      }
      const folderId = this.destination(data.folderId);
      this.sql.exec("DELETE FROM paper_locations WHERE paper = ?", id);
      if (folderId) this.sql.exec("INSERT INTO paper_locations (paper, folderId) VALUES (?, ?)", id, folderId);
      return {};
    }));
  }
}
