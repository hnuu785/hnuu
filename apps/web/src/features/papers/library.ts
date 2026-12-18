import { api, ApiError } from "./api";
import type { PaperCache } from "./cache";
import { MAX_BYTES, MAX_PDF_MIB, remainingBytes, type Changes, type Draft, type FolderId, type FolderLayout, type Paper } from "./model";

export type Entry = { paper: Paper; pending: boolean; conflict: boolean };
export type DocumentFile = {
  paper: Paper;
  original: Blob;
  changes: Changes;
  pending: boolean;
};

export function pdfBlob(original: Blob, changes: Changes) {
  const parts = changes.mode === "append" ? [original, changes.bytes] : [changes.bytes];
  return new Blob(parts, { type: "application/pdf" });
}

export function download(blob: Blob, filename: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

export function errorMessage(error: unknown) {
  if (error instanceof ApiError) {
    switch (error.status) {
      case 401: return "로그인이 만료되었습니다. 다시 로그인해 주세요.";
      case 404: return "다른 기기에서 삭제된 논문입니다.";
      case 409: return "다른 기기에서 변경했습니다. 이 기기의 사본을 다운로드한 후 서버본을 열어 주세요.";
      case 413: return `주석을 포함한 PDF는 파일당 ${MAX_PDF_MIB} MB까지 서버에 저장할 수 있습니다.`;
      case 429: return "로그인 시도가 많습니다. 5분 후 다시 시도해 주세요.";
    }
  }
  if (error instanceof DOMException && error.name === "QuotaExceededError") {
    return "이 기기의 브라우저 저장 공간이 부족합니다.";
  }
  return "저장소에 연결하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.";
}

export async function listEntries(cache: PaperCache) {
  const drafts = await cache.listDrafts();
  let offline = false;
  let papers: Paper[];
  let layout: FolderLayout;
  try {
    const listing = await api.list();
    papers = listing.papers;
    layout = {
      folders: listing.folders,
      locations: Object.fromEntries(papers.map(paper => [paper.id, paper.folderId])),
      ordering: Object.fromEntries(papers.map(({ id, uploadedAt, uploadOrder, pinned }) =>
        [id, { uploadedAt, uploadOrder, pinned }])),
    };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    offline = true;
    papers = await cache.listSaved();
    const cached = await cache.getLayout();
    if (cached) papers = papers.filter(paper => Object.hasOwn(cached.locations, paper.id));
    layout = cached ?? { folders: [], locations: {} };
  }
  if (!offline) await cache.putLayout(layout).catch(() => undefined);
  const folderIds = new Set(layout.folders.map(folder => folder.id));
  function withLayout(paper: Paper): Paper {
    const id = Object.hasOwn(layout.locations, paper.id) ? layout.locations[paper.id] : paper.folderId;
    return { ...paper, ...layout.ordering?.[paper.id], folderId: id && folderIds.has(id) ? id : null };
  }
  const rows = new Map<string, Entry>();
  for (const paper of papers) {
    rows.set(paper.id, { paper: withLayout(paper), pending: false, conflict: false });
  }
  for (const { paper, at } of drafts) {
    const remote = rows.get(paper.id);
    rows.set(paper.id, {
      paper: { ...withLayout(paper), updatedAt: at },
      pending: true,
      conflict: !offline && (remote?.paper.version ?? 0) !== paper.version,
    });
  }
  return { offline, folders: layout.folders, entries: [...rows.values()] };
}

export async function originalFor(cache: PaperCache, paper: Paper) {
  const local = await cache.getOriginal(paper.id);
  if (local) return local;
  const original = await api.original(paper.id);
  if (original.size !== paper.size) throw new Error("Incomplete PDF");
  await cache.putOriginal(paper.id, original);
  return original;
}

export async function openPaper(cache: PaperCache, paper: Paper): Promise<DocumentFile> {
  const original = await originalFor(cache, paper);
  const draft = await cache.getDraft(paper.id);
  if (draft) return { original, paper: draft.paper, changes: draft.changes, pending: true };

  // Recheck the revision even if the list was loaded before another device saved.
  let changes;
  try {
    changes = await api.changes(paper.id);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const saved = await cache.getSaved(paper.id);
    if (!saved) throw error;
    return { original, paper: saved.paper, changes: saved.changes, pending: false };
  }
  const latest = { ...paper, version: changes.version };
  await cache.putSaved({ paper: latest, changes, at: Date.now() });
  return { original, paper: latest, changes, pending: false };
}

export async function identify(file: File, folderId: FolderId): Promise<Paper> {
  if (file.size > MAX_BYTES) throw new ApiError(413);
  if (!(await file.slice(0, 1024).text()).includes("%PDF-")) throw new ApiError(400);
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  const id = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("");
  const name = file.name.replace(/[/\\]/g, "_");
  const now = Date.now();
  return { id, name, folderId, pinned: false, uploadedAt: now, uploadOrder: null, size: file.size, version: 0, updatedAt: now };
}

export async function addPaper(cache: PaperCache, paper: Paper, original: File): Promise<DocumentFile> {
  await cache.putOriginal(paper.id, original);
  const changes: Changes = { mode: "append", bytes: new Blob() };
  await cache.putDraft({ paper, changes, at: paper.updatedAt });
  return { paper, original, changes, pending: true };
}

// PDF.js writes incremental updates. Keep the immutable original on both sides
// and send just its suffix, falling back to the full PDF if it was rewritten.
export async function changesFor(original: Blob, data: Uint8Array<ArrayBuffer>): Promise<Changes> {
  // Avoid making a second full-size ArrayBuffer while PDF.js holds the edited PDF.
  const step = 2 * 1024 * 1024;
  let append = data.length >= original.size;
  for (let offset = 0; append && offset < original.size; offset += step) {
    const chunk = new Uint8Array(await original.slice(offset, offset + step).arrayBuffer());
    for (let i = 0; append && i < chunk.length; i++) append = chunk[i] === data[offset + i];
  }
  return append
    ? { mode: "append", bytes: new Blob([data.subarray(original.size)]) }
    : { mode: "full", bytes: new Blob([data]) };
}

export async function syncDraft(cache: PaperCache, draft: Draft, original: Blob): Promise<Paper> {
  let { paper } = draft;
  // Keep an oversized draft locally so the editor can still recover or export it.
  if (draft.changes.bytes.size > remainingBytes(draft.changes.mode, original.size)) {
    throw new ApiError(413);
  }
  if (paper.version === 0) {
    paper = await api.create(paper, original);
    if (draft.changes.bytes.size) {
      await cache.putDraft({ ...draft, paper });
      paper = await api.save(paper, draft.changes);
    }
  } else {
    paper = await api.save(paper, draft.changes);
  }
  await cache.putSaved({ ...draft, paper });
  await cache.removeDraft(paper.id, draft.at);
  return paper;
}
