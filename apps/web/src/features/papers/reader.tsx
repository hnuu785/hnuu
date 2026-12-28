import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CheckCheck, CloudOff, CornerUpLeft, Download, Eye, LoaderCircle, Save } from "lucide-react";
import { autosave, type SaveState } from "./autosave";
import type { PaperCache } from "./cache";
import { download, pdfBlob, type DocumentFile } from "./library";
import { loadViewer, type Viewer } from "./viewer";
import styles from "./reader.module.css";

const statusLabel = {
  loading: "PDF 여는 중",
  saving: "저장 중",
  saved: "이 기기와 서버에 저장됨",
  local: "이 기기에만 저장됨",
  failed: "저장 실패",
};

type Props = { onClose: () => void } & (
  | { readOnly: true; file: { name: string; pdf: Blob }; cache?: never }
  | { readOnly?: false; file: DocumentFile; cache: PaperCache }
);

export function Reader({ file, cache, readOnly, onClose }: Props) {
  const filename = readOnly ? file.name : file.paper.name;
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const saves = useRef<ReturnType<typeof autosave> | null>(null);
  const [state, setState] = useState<SaveState>("loading");
  const [issue, setIssue] = useState("");
  const [broken, setBroken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const el = dialog.current!;
    el.showModal();
    const update = (next: SaveState, message = "") => {
      if (signal.aborted) return;
      setState(next);
      setIssue(message);
    };
    const pdf = readOnly ? file.pdf : pdfBlob(file.original, file.changes);
    const changed = readOnly ? undefined : () => saves.current?.schedule();
    loadViewer(frame.current!, pdf, filename, signal, setCanGoBack, changed)
      .then((app) => {
        if (signal.aborted) return;
        viewer.current = app;
        if (!readOnly) saves.current = autosave(app, file, cache, update, signal);
      })
      .catch(() => {
        if (!signal.aborted) setBroken(true);
      });
    return () => {
      controller.abort();
      el.close();
      saves.current = null;
      viewer.current = null;
    };
  }, [file, cache, readOnly, filename]);

  async function act(action: "close" | "save" | "download") {
    if (readOnly) {
      if (action === "close") onClose();
      return;
    }
    setBusy(true);
    try {
      const safe = await saves.current?.flush(true);
      if (action === "close" && safe !== false) onClose();
      if (action === "download" && viewer.current) {
        const data = await viewer.current.export();
        download(new Blob([data], { type: "application/pdf" }), file.paper.name.replace(/\.pdf$/i, "") + "-annotated.pdf");
      }
    } catch {
      setIssue("PDF를 저장하지 못했습니다. 편집을 마친 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  const disabled = busy || state === "loading";
  return (
    <dialog ref={dialog} aria-label={filename} className={styles.reader}
      onCancel={(event) => { event.preventDefault(); if (!busy) void act("close"); }}>
      <header className={styles.bar}>
        <button type="button" onClick={() => act("close")} disabled={busy} aria-label="서재로 돌아가기">
          <ArrowLeft size={18} /><span>서재</span>
        </button>
        {canGoBack && (
          <button type="button" className={styles.back} disabled={busy} onClick={() => viewer.current?.goBack()}
            aria-label="읽던 곳으로 돌아가기" title="읽던 곳으로 돌아가기">
            <CornerUpLeft size={17} />읽던 곳으로
          </button>
        )}
        <div className={styles.title} title={filename}>{filename}</div>
        {readOnly && <div className={styles.state}><Eye size={16} />읽기 전용</div>}
        {!readOnly && !broken && <>
          <div role="status" className={styles.state} aria-label={statusLabel[state]} title={statusLabel[state]}>
            {state === "saved" ? <CheckCheck size={17} /> : disabled || state === "saving"
              ? <LoaderCircle size={16} className={styles.spin} /> : <CloudOff size={17} />}
            <span>{statusLabel[state]}</span>
          </div>
          <button onClick={() => act("save")} disabled={disabled} aria-label="지금 저장" title="지금 저장">
            <Save size={17} /><span>저장</span>
          </button>
          <button onClick={() => act("download")} disabled={disabled} className={styles.export}
            aria-label="주석 포함 PDF 다운로드" title="주석 포함 PDF 다운로드">
            <Download size={17} /><span>주석 포함 PDF</span>
          </button>
        </>}
      </header>
      {issue && <div role="alert" className={styles.problem}>{statusLabel[state]}. {issue}</div>}
      {broken && <p role="alert">이 PDF를 열 수 없습니다. 파일 상태를 확인해 주세요.</p>}
      <iframe title="논문 PDF" ref={frame} hidden={broken} />
    </dialog>
  );
}
