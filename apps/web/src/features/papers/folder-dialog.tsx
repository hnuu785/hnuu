import { useEffect, useRef, useState, type FormEvent } from "react";
import { Folder as FolderIcon, Library, X } from "lucide-react";
import { api, ApiError } from "./api";
import { branch, type FolderAction } from "./folders";
import type { Folder, FolderId } from "./model";
import styles from "./paper-room.module.css";

export function folderIssue(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === "duplicate_name") return "같은 위치에 이 이름의 폴더가 있습니다.";
    if (error.code === "invalid_name") return "폴더 이름은 1~80자로 입력해 주세요. 슬래시와 역슬래시는 쓸 수 없습니다.";
    if (error.code === "invalid_move") return "자기 자신이나 하위 폴더로 옮길 수 없습니다.";
    if (error.status === 404 || error.code === "folder_changed") {
      return "다른 기기에서 내용이 변경됐습니다. 목록을 확인한 뒤 다시 시도해 주세요.";
    }
  }
  return "변경 사항을 저장하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.";
}

type Props = {
  action: FolderAction;
  folders: Folder[];
  onClose: () => void;
  onSaved: (message: string) => void;
  onStale: (error: unknown) => void;
};

export function FolderDialog({ action, folders, onClose, onSaved, onStale }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(action.type === "rename" ? action.folder.name : "");
  const [selected, setSelected] = useState<FolderId | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const removal = action.type === "delete" ? action : null;
  const children = removal ? removal.snapshot.folders.length - 1 : 0;
  const papers = removal?.snapshot.papers.length ?? 0;
  const nonempty = children + papers > 0;
  const moving = action.type === "move" ? action.item : null;
  const source = moving && ("parentId" in moving ? moving.parentId : moving.folderId);
  const title = {
    create: "새 폴더", rename: "폴더 이름 변경", delete: "폴더 삭제",
    move: moving && "parentId" in moving ? "폴더 이동" : "논문 이동",
  }[action.type];
  const submit = { create: "만들기", rename: "변경", move: "이동", delete: nonempty ? "모두 삭제" : "삭제" }[action.type];
  const disabled = busy || (moving ? selected === undefined : removal ? removal.pending : !name.trim());

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    field.current?.select();
    return () => dialog.close();
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (disabled) return;
    setBusy(true);
    setError("");
    try {
      switch (action.type) {
        case "create":
          await api.createFolder(name.trim(), action.parentId);
          onSaved("폴더를 만들었습니다.");
          break;
        case "rename":
          await api.renameFolder(action.folder.id, name.trim());
          onSaved("폴더 이름을 변경했습니다.");
          break;
        case "move":
          if (selected === undefined) return;
          await api.move(action.item, selected);
          onSaved("이동했습니다.");
          break;
        case "delete":
          await api.removeFolder(action.folder.id, action.snapshot);
          onSaved("폴더를 삭제했습니다.");
          break;
      }
    } catch (cause) {
      if (cause instanceof ApiError && (cause.status === 401 || cause.status === 404 || cause.code === "folder_changed")) {
        onStale(cause);
      } else setError(folderIssue(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby="folder-title"
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
      <form onSubmit={save}>
        <header>
          <h2 id="folder-title">{title}</h2>
          <button className={styles.iconButton} type="button" disabled={busy} aria-label="닫기" onClick={onClose}><X size={19} /></button>
        </header>
        {moving ? <>
          <p className={styles.subject}>{moving.name}</p>
          <div className={styles.destinations} role="radiogroup" aria-label="이동할 위치">
            <label>
              <input type="radio" name="destination" aria-label="서재" disabled={busy || !source}
                checked={selected === null} onChange={() => setSelected(null)} />
              <Library size={18} />서재{!source && <small>현재 위치</small>}
            </label>
            {branch(folders, null, "parentId" in moving ? moving.id : undefined).map(({ folder, depth }) => (
              <label key={folder.id} style={{ paddingLeft: 12 + Math.min(depth + 1, 6) * 14 }}>
                <input type="radio" name="destination" aria-label={folder.name} disabled={busy || source === folder.id}
                  checked={selected === folder.id} onChange={() => setSelected(folder.id)} />
                <FolderIcon size={18} />{folder.name}
                {source === folder.id && <small>현재 위치</small>}
              </label>
            ))}
          </div>
          {!source && folders.every(f => f.parentId || f.id === moving.id) && <p>서재에 새 폴더를 먼저 만들어 주세요.</p>}
        </> : removal ? <>
          <p className={styles.subject}>{removal.folder.name}</p>
          <p>{nonempty ? "폴더 안에 있는 파일을 전부 삭제하시겠습니까?" : "이 빈 폴더를 삭제하시겠습니까?"}</p>
          {nonempty && <p className={styles.caution}>하위 폴더 {children}개, 논문 {papers}편과 저장된 형광펜 및 주석도 함께 삭제되며 복구할 수 없습니다.</p>}
          {removal.pending && <p role="alert" className={styles.alert}>저장 대기 중인 논문이 있습니다. 먼저 동기화하거나 기기 사본을 정리해 주세요.</p>}
        </> : (
          <label className={styles.nameField}>폴더 이름
            <input ref={field} value={name} maxLength={80} required placeholder="폴더 이름 입력"
              disabled={busy} onChange={event => { setName(event.target.value); setError(""); }} />
          </label>
        )}
        {error && <div role="alert" className={styles.alert}>{error}</div>}
        <footer>
          <button type="button" className={styles.lock} onClick={onClose} disabled={busy}>취소</button>
          <button type="submit" className={removal ? styles.danger : styles.primary} disabled={disabled}>{submit}</button>
        </footer>
      </form>
    </dialog>
  );
}
