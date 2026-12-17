import type { Changes, Draft, FolderLayout, Paper, Session } from "./model";

type Snapshot = "draft" | "saved";
type Store = "original" | Snapshot;
type Sealed = { iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer };

export type PaperCache = {
  getOriginal(id: string): Promise<Blob | null>;
  putOriginal(id: string, bytes: Blob): Promise<void>;
  getDraft(id: string): Promise<Draft | null>;
  putDraft(draft: Draft): Promise<void>;
  listDrafts(): Promise<Draft[]>;
  getSaved(id: string): Promise<Draft | null>;
  listSaved(): Promise<Paper[]>;
  getLayout(): Promise<FolderLayout | null>;
  putLayout(layout: FolderLayout): Promise<void>;
  putSaved(draft: Draft): Promise<void>;
  removeDraft(id: string, at: number): Promise<void>;
  remove(id: string): Promise<void>;
  removeSynced(ids: string[]): Promise<void>;
  close(): void;
};

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function importKey(hex: string) {
  if (!/^[a-f0-9]{64}$/i.test(hex)) throw new Error("저장 키가 올바르지 않습니다.");
  const raw = Uint8Array.from({ length: 32 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function openCache({ libraryId, cacheKey }: Session): Promise<PaperCache> {
  const key = await importKey(cacheKey);
  const stores: Store[] = ["original", "draft", "saved"];
  const request = indexedDB.open(`hnuu-papers-${libraryId}`, 1);
  request.onupgradeneeded = () => {
    for (const name of stores) request.result.createObjectStore(name);
  };
  const db = await result(request);
  db.onversionchange = () => db.close();

  function read(store: Store) {
    return db.transaction(store).objectStore(store);
  }

  function write(scope: Store | Store[], run: (tx: IDBTransaction) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(scope, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      run(tx);
    });
  }

  function params(store: Store, id: string, iv: Sealed["iv"]) {
    const additionalData = new TextEncoder().encode(JSON.stringify([db.name, store, id]));
    return { name: "AES-GCM", iv, additionalData };
  }

  async function put(store: Store, id: string, data: Blob) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt(params(store, id, iv), key, await data.arrayBuffer());
    await write(store, (tx) => tx.objectStore(store).put({ iv, ciphertext }, id));
  }

  async function get(store: Store, id: string) {
    const record: Sealed | undefined = await result(read(store).get(id));
    if (!record) return null;
    const data = await crypto.subtle.decrypt(params(store, id, record.iv), key, record.ciphertext);
    return { data, iv: record.iv };
  }

  function putSnapshot(store: Snapshot, { paper, changes, at }: Draft) {
    // A single encrypted record keeps metadata and binary data together without base64.
    const header = JSON.stringify({ paper, mode: changes.mode, at });
    return put(store, paper.id, new Blob([header, "\n", changes.bytes]));
  }

  async function snapshot(store: Snapshot, id: string) {
    const record = await get(store, id);
    if (!record) return null;
    const bytes = new Uint8Array(record.data);
    const split = bytes.indexOf(10);
    const header = new TextDecoder().decode(bytes.subarray(0, split));
    const { paper, mode, at }: Omit<Draft, "changes"> & Pick<Changes, "mode"> = JSON.parse(header);
    const changes = { mode, bytes: new Blob([bytes.subarray(split + 1)]) };
    return { draft: { paper, changes, at }, iv: record.iv };
  }

  return {
    async getOriginal(id) {
      const record = await get("original", id);
      return record ? new Blob([record.data], { type: "application/pdf" }) : null;
    },
    putOriginal: (id, bytes) => put("original", id, bytes),
    getDraft: async (id) => (await snapshot("draft", id))?.draft ?? null,
    putDraft: (draft) => putSnapshot("draft", draft),
    async listDrafts() {
      const drafts: Draft[] = [];
      for (const id of await result(read("draft").getAllKeys())) {
        const record = await snapshot("draft", String(id));
        if (record) drafts.push(record.draft);
      }
      return drafts;
    },
    getSaved: async (id) => (await snapshot("saved", id))?.draft ?? null,
    async listSaved() {
      const papers: Paper[] = [];
      for (const id of await result(read("saved").getAllKeys())) {
        const record = await snapshot("saved", String(id));
        if (record) papers.push(record.draft.paper);
      }
      return papers;
    },
    putSaved: (draft) => putSnapshot("saved", draft),
    // Original file keys are always SHA-256 hex strings. A reserved key keeps
    // the encrypted directory compatible with existing databases and open tabs.
    async getLayout() {
      const entry = await get("original", "folder-layout");
      return entry ? JSON.parse(new TextDecoder().decode(entry.data)) : null;
    },
    putLayout: (layout) => put("original", "folder-layout", new Blob([JSON.stringify(layout)])),
    async removeDraft(id, at) {
      const record = await snapshot("draft", id);
      if (!record || record.draft.at !== at) return;
      // Decryption runs outside IndexedDB. Compare the nonce inside the delete transaction
      // so that a later write in another tab can never be deleted by this acknowledgement.
      await write("draft", (tx) => {
        const store = tx.objectStore("draft");
        const current = store.get(id);
        current.onsuccess = () => {
          const value: Sealed | undefined = current.result;
          if (value && record.iv.every((byte, i) => byte === value.iv[i])) store.delete(id);
        };
      });
    },
    remove: (id) => write(stores, (tx) => {
      for (const store of stores) tx.objectStore(store).delete(id);
    }),
    removeSynced: (ids) => write(stores, (tx) => {
      // A second tab may have written a draft after the confirmation was shown.
      for (const id of ids) {
        const pending = tx.objectStore("draft").getKey(id);
        pending.onsuccess = () => {
          if (pending.result !== undefined) return;
          tx.objectStore("original").delete(id);
          tx.objectStore("saved").delete(id);
        };
      }
    }),
    close: () => db.close(),
  };
}
