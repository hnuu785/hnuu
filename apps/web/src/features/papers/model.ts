export { MAX_BYTES, MAX_PDF_MIB, remainingBytes } from "../../../../../packages/papers/limits";

export type PublicPaper = {
  id: string;
  name: string;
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
