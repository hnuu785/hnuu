export { MAX_BYTES, MAX_PDF_MIB, remainingBytes } from "../../../../../packages/papers/limits";

export type FolderId = string | null;
export type Folder = { id: string; name: string; parentId: FolderId };
export type Listing<T> = { folders: Folder[]; papers: T[] };
export type FolderSnapshot = Listing<Pick<Paper, "id" | "folderId" | "version">>;
export type FolderLayout = {
  folders: Folder[];
  locations: Record<string, FolderId>;
  ordering?: Record<string, Pick<PublicPaper, "uploadedAt" | "uploadOrder" | "pinned">>;
};

export type PublicPaper = {
  id: string;
  name: string;
  folderId: FolderId;
  pinned: boolean;
  uploadedAt: number | null;
  uploadOrder: number | null;
  size: number;
  updatedAt: number;
};

export type Paper = PublicPaper & { version: number };

export type Session = {
  authenticated: true;
  libraryId: string;
  cacheKey: string;
};

export type Changes = { mode: "append" | "full"; bytes: Blob };
export type Draft = { paper: Paper; changes: Changes; at: number };
