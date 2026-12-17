import { useSyncExternalStore } from "react";
import type { Entry } from "./library";
import type { Folder, FolderId, FolderSnapshot, PublicPaper } from "./model";

export type Movable = Folder | PublicPaper;
export type FolderAction =
  | { type: "create"; parentId: FolderId }
  | { type: "rename"; folder: Folder }
  | { type: "move"; item: Movable }
  | { type: "delete"; folder: Folder; snapshot: FolderSnapshot; pending: boolean };

function subscribe(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

function currentId() {
  return new URLSearchParams(window.location.hash.slice(1)).get("folder");
}

export function visit(id: FolderId) {
  window.location.hash = id ? "folder=" + encodeURIComponent(id) : "library";
}

export function useDirectory(folders: Folder[]) {
  const requested = useSyncExternalStore(subscribe, currentId, () => null);
  const index = new Map(folders.map(folder => [folder.id, folder]));
  const path: Folder[] = [];
  let current = requested && index.get(requested);
  while (current) {
    path.push(current);
    current = current.parentId && index.get(current.parentId);
  }
  const id = path[0]?.id ?? null;
  return { id, path: path.reverse(), children: folders.filter(folder => folder.parentId === id) };
}

// Traverse iteratively so deep trees never consume the call stack.
export function branch(folders: Folder[], root: FolderId, skip?: string) {
  const children = new Map<FolderId, Folder[]>();
  for (const folder of folders) {
    if (folder.id === skip) continue;
    const group = children.get(folder.parentId) ?? [];
    group.push(folder);
    children.set(folder.parentId, group);
  }
  const rows: { folder: Folder; depth: number }[] = [];
  const stack = (children.get(root) ?? []).map(folder => ({ folder, depth: 0 })).reverse();
  while (stack.length) {
    const row = stack.pop()!;
    rows.push(row);
    const group = children.get(row.folder.id) ?? [];
    for (let i = group.length - 1; i >= 0; i--) stack.push({ folder: group[i], depth: row.depth + 1 });
  }
  return rows;
}

export function confirmRemoval(folder: Folder, all: Folder[], entries: Entry[]): FolderAction {
  const folders = [folder, ...branch(all, folder.id).map(row => row.folder)];
  const ids = new Set(folders.map(f => f.id));
  const contents = entries.filter(({ paper }) => paper.folderId && ids.has(paper.folderId));
  const papers = contents.map(({ paper: { id, version, folderId } }) => ({ id, version, folderId }));
  return {
    type: "delete", folder, snapshot: { folders, papers },
    pending: contents.some(entry => entry.pending),
  };
}
