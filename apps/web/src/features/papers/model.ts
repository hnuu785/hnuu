export const MAX_BYTES = 32 * 1024 * 1024;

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
