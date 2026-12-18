"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Download, Eye, EyeOff, FolderPlus, LockKeyhole, LogOut, Plus, RefreshCw, Trash2, UploadCloud } from "lucide-react";
import { api, ApiError } from "./api";
import { openCache, type PaperCache } from "./cache";
import {
  addPaper, download, errorMessage, identify, listEntries, openPaper, originalFor,
  type DocumentFile, type Entry,
} from "./library";
import { FolderDialog, folderIssue } from "./folder-dialog";
import { confirmRemoval, useDirectory, visit, type FolderAction } from "./folders";
import { MAX_PDF_MIB, type Folder, type Session } from "./model";
import { Reader } from "./reader";
import { PublicLibrary } from "./public-library";
import { Shelf } from "./shelf";
import styles from "./paper-room.module.css";

export function PaperRoom() {
  const [cache, setCache] = useState<PaperCache | null>(null);
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState("");
  const [reveal, setReveal] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    let stopped = false;
    api.session().then(async (session) => {
      if (!session || stopped) return;
      const store = await openCache(session);
      if (stopped) store.close();
      else setCache(store);
    }).catch((error) => {
      if (!stopped) setProblem(errorMessage(error));
    }).finally(() => { if (!stopped) setBusy(false); });
    return () => { stopped = true; };
  }, []);

  useEffect(() => {
    if (!cache) return;
    function lock() { setCache(null); }
    window.addEventListener("storage", onStorage);
    function onStorage(event: StorageEvent) {
      if (event.key === "paper-read-lock") lock();
    }
    return () => { window.removeEventListener("storage", onStorage); cache?.close(); };
  }, [cache]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const password = String(new FormData(form).get("password"));
    setBusy(true);
    setProblem("");
    try {
      const session: Session = await api.login(password);
      const store = await openCache(session);
      form.reset();
      setReveal(false);
      setSigningIn(false);
      setCache(store);
    } catch (error) {
      setProblem(error instanceof ApiError && error.status === 401
        ? "비밀번호가 일치하지 않습니다." : errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (cache) {
    return <Library cache={cache} lock={() => {
      setCache(null);
      localStorage.setItem("paper-read-lock", String(Date.now()));
    }} />;
  }

  if (!signingIn) {
    return <PublicLibrary checking={busy} onLogin={() => {
      setProblem("");
      setSigningIn(true);
    }} />;
  }

  return (
    <section className={styles.gate} aria-labelledby="room-title">
      <div className={styles.emblem}><BookOpen size={26} strokeWidth={1.8} /></div>
      <h1 id="room-title">Paper Read</h1>
      <p>논문을 올리거나 편집하려면 비밀번호를 입력해 주세요.</p>
      <form onSubmit={login}>
        <div className={styles.field}>
          <LockKeyhole size={17} />
          <input name="password" type={reveal ? "text" : "password"} aria-label="비밀번호" placeholder="비밀번호"
            autoComplete="current-password" required maxLength={256} />
          <button type="button" className={styles.iconButton} onClick={() => setReveal(!reveal)}
            aria-label={reveal ? "비밀번호 숨기기" : "비밀번호 보기"}>
            {reveal ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
        {problem && <div role="alert" className={styles.alert}>{problem}</div>}
        <button type="submit" disabled={busy} className={styles.primary}>서재 열기<ArrowRight size={17} /></button>
      </form>
      <button className={styles.back} disabled={busy} onClick={() => {
        setSigningIn(false);
        setReveal(false);
      }}><ArrowLeft size={15} />읽기 전용으로 돌아가기</button>
    </section>
  );
}

function Library({ cache, lock }: { cache: PaperCache; lock: () => void }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const directory = useDirectory(folders);
  const [action, setAction] = useState<FolderAction | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [document, setDocument] = useState<DocumentFile | null>(null);
  const [drag, setDrag] = useState(false);
  const [offline, setOffline] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  const run = useCallback(async (work: () => Promise<void>, folderAction = false) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) lock();
      else if (folderAction) setError(folderIssue(error));
      else setError(error instanceof ApiError && error.status === 400
        ? "올바른 PDF 파일을 선택해 주세요." : errorMessage(error));
    } finally {
      setBusy(false);
    }
  }, [lock]);

  const reload = useCallback(async () => {
    const list = await listEntries(cache);
    setEntries(list.entries);
    setFolders(list.folders);
    setOffline(list.offline);
  }, [cache]);
  const refresh = useCallback(() => run(reload), [run, reload]);

  useEffect(() => {
    if (document) return;
    const timer = setTimeout(refresh, 0);
    window.addEventListener("online", refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("online", refresh);
    };
  }, [refresh, document]);

  function upload(file?: File) {
    if (!file || busy) return;
    void run(async () => {
      const paper = await identify(file, directory.id);
      const existing = entries.find((entry) => entry.paper.id === paper.id);
      if (existing) {
        if (existing.paper.folderId !== directory.id) visit(existing.paper.folderId);
        setDocument(await openPaper(cache, existing.paper));
        return;
      }
      setDocument(await addPaper(cache, paper, file));
    });
  }

  function onSaved(message: string) {
    setAction(null);
    void run(async () => {
      if (action?.type === "delete" && action.snapshot.papers.length) {
        await cache.removeSynced(action.snapshot.papers.map(paper => paper.id));
      }
      await reload();
      setNotice(message);
    });
  }

  function onStale(error: unknown) {
    setAction(null);
    if (error instanceof ApiError && error.status === 401) return lock();
    void run(async () => {
      await reload();
      setError(folderIssue(error));
    });
  }

  function remove(entry: Entry) {
    const { paper, conflict } = entry;
    const question = conflict
      ? "이 기기에서 저장 대기 중인 수정본만 삭제하고 서버 상태를 불러올까요?"
      : "이 논문의 원본과 주석을 이 기기와 서버에서 삭제할까요?";
    if (!window.confirm(paper.name + "\n\n" + question)) return;
    void run(async () => {
      if (paper.version > 0 && !conflict) await api.remove(paper);
      await cache.remove(paper.id);
      await reload();
    });
  }

  return (
    <section className={styles.library}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrag(true); }
      }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        if (!action && !document) upload(e.dataTransfer.files[0]);
      }}>
      <header className={styles.tools}>
        <h1>Paper Read</h1>
        <button type="button" disabled={busy} className={styles.iconButton} onClick={refresh} aria-label="서재 새로고침" title="서재 새로고침"><RefreshCw size={17} /></button>
        <button type="button" disabled={busy} className={styles.lock} onClick={() => run(async () => {
          await api.logout();
          lock();
        })}><LogOut size={16} />로그아웃</button>
      </header>
      <p className={styles.notice}><Eye size={17} />폴더, 논문, 저장한 형광펜과 주석은 누구나 볼 수 있습니다.</p>
      <input ref={picker} type="file" accept=".pdf,application/pdf" disabled={busy} hidden onChange={(event) => {
        upload(event.currentTarget.files?.[0]);
        event.currentTarget.value = "";
      }} />
      {error && <div className={styles.alert} role="alert">{error}</div>}
      {offline && <div className={styles.alert} role="status">이 기기에 저장된 논문만 표시합니다. 폴더 정리는 온라인에서 가능합니다.</div>}
      {busy && !entries.length && !folders.length && <div role="status" className={styles.progress}>서재를 불러오는 중입니다.</div>}
      {notice && <div className={styles.toast} role="status">{notice}</div>}
      {drag && !busy ? (
        <button className={styles.drop} data-drag={drag} onClick={() => picker.current?.click()}>
          <span className={styles.emblem}><UploadCloud size={26} /></span>
          PDF를 놓으면 현재 폴더에 추가됩니다
          <small>주석 포함 파일당 최대 {MAX_PDF_MIB} MB</small>
        </button>
      ) : (
        <Shelf directory={directory} busy={busy} entries={entries}
          onOpen={({ paper }) => run(async () => { setDocument(await openPaper(cache, paper)); })}
          empty={<button className={styles.drop} onClick={() => picker.current?.click()}>
            <span className={styles.emblem}><UploadCloud size={26} /></span>
            PDF를 여기에 놓거나 기기에서 선택하세요
            <small>주석 포함 파일당 최대 {MAX_PDF_MIB} MB</small>
          </button>}
          editor={{
            offline,
            controls: <div className={styles.controls}>
              <button disabled={busy || offline} className={styles.newFolder}
                onClick={() => setAction({ type: "create", parentId: directory.id })}>
                <FolderPlus size={18} />새 폴더
              </button>
              <button disabled={busy} className={styles.primary} onClick={() => picker.current?.click()}>
                <Plus size={18} />PDF 추가
              </button>
            </div>,
            rename: folder => setAction({ type: "rename", folder }),
            remove: folder => setAction(confirmRemoval(folder, folders, entries)),
            choose: item => setAction({ type: "move", item }),
            move: (item, destination) => run(async () => {
              await api.move(item, destination);
              await reload();
              setNotice("이동했습니다.");
            }, true),
            togglePin: ({ paper }) => run(async () => {
              await api.setPin(paper.id, !paper.pinned);
              await reload();
              setNotice(paper.pinned ? "고정을 해제했습니다." : "목록 상단에 고정했습니다.");
            }),
            movable: entry => entry.paper.version > 0 && !entry.conflict,
            status: ({ pending, conflict }) => pending &&
              <span className={styles.warning}>{conflict ? "서버와 버전이 다름" : "기기에 저장됨"}</span>,
            actions: entry => <>
              <button className={styles.iconButton} disabled={busy} aria-label="원본 다운로드" title="원본 다운로드"
                onClick={() => run(async () => download(await originalFor(cache, entry.paper), entry.paper.name))}><Download size={18} /></button>
              <button className={styles.iconButton} disabled={busy} aria-label={entry.conflict ? "기기 사본 지우기" : "논문 삭제"}
                title={entry.conflict ? "기기 사본 지우기" : "논문 삭제"} onClick={() => remove(entry)}><Trash2 size={17} /></button>
            </>,
          }} />
      )}
      {action && <FolderDialog action={action} folders={folders} onClose={() => setAction(null)}
        onSaved={onSaved} onStale={onStale} />}
      {document && <Reader cache={cache} file={document} onClose={() => setDocument(null)} />}
    </section>
  );
}
