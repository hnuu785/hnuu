import type { PaperCache } from "./cache";
import { changesFor, errorMessage, syncDraft, type DocumentFile } from "./library";
import type { Draft } from "./model";
import type { Viewer } from "./viewer";

export type SaveState = "loading" | "saving" | "local" | "saved" | "failed";

export function autosave(
  viewer: Viewer, file: DocumentFile, cache: PaperCache,
  update: (state: SaveState, message?: string) => void,
  signal: AbortSignal,
) {
  let hash = "";
  let pending = file.pending;
  let paper = file.paper;
  let changes = file.changes;
  let current: Promise<boolean> | undefined;
  let timer: number | undefined;
  let retry = false;

  async function write(): Promise<boolean> {
    try {
      const next = viewer.hash();
      if (next !== hash) {
        update("saving");
        const data = await viewer.export();
        changes = await changesFor(file.original, data);
        const draft = { paper, changes, at: Date.now() };
        await cache.putDraft(draft);
        hash = next;
        pending = true;
      }
      if (!pending) {
        update("saved");
        return true;
      }
      const draft: Draft | null = await cache.getDraft(paper.id);
      if (!draft) throw new Error("Missing local draft");
      update("saving");
      paper = await syncDraft(cache, draft, file.original);
      pending = false;
      update("saved");
      return true;
    } catch (error) {
      const local = pending && hash === viewer.hash();
      update(local ? "local" : "failed", errorMessage(error));
      return local;
    }
  }

  // Serialize saves. Edits during an upload trigger one more pass with the new version.
  async function flush(manual = false): Promise<boolean> {
    clearTimeout(timer);
    if (manual) viewer.commit();
    if (current) {
      retry = true;
      return current;
    }
    current = (async () => {
      let safe = false;
      do {
        retry = false;
        safe = await write();
      } while (!signal.aborted && retry && safe && viewer.hash() !== hash);
      return safe && viewer.hash() === hash;
    })().finally(() => { current = undefined; });
    return current;
  }

  function check() {
    if (signal.aborted || viewer.hash() === hash) return;
    void flush();
  }

  function schedule() {
    if (signal.aborted) return;
    clearTimeout(timer);
    timer = window.setTimeout(check, 280);
  }

  const poll = window.setInterval(check, 1400);
  const reconnect = () => { if (pending) void flush(); };
  window.addEventListener("online", reconnect, { signal });
  window.addEventListener("beforeunload", (event) => {
    if (viewer.hash() !== hash) {
      event.preventDefault();
      event.returnValue = true;
    }
  }, { signal });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) void flush(true);
  }, { signal });
  signal.addEventListener("abort", () => {
    clearTimeout(timer);
    clearInterval(poll);
  }, { once: true });
  void flush();

  return { flush, schedule };
}
