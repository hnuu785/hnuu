import { useState, type DragEvent, type ReactNode } from "react";
import { ArrowUp, ChevronRight, FileText, Folder, FolderInput, Library, Pencil, Trash2 } from "lucide-react";
import { visit, type Movable, type useDirectory } from "./folders";
import type { Folder as FolderInfo, FolderId, PublicPaper } from "./model";
import styles from "./paper-room.module.css";

const date = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "short", day: "numeric" });
type Directory = ReturnType<typeof useDirectory>;

type Editor<T> = {
  offline: boolean;
  controls: ReactNode;
  rename: (folder: FolderInfo) => void;
  remove: (folder: FolderInfo) => void;
  choose: (item: Movable) => void;
  move: (item: Movable, destination: FolderId) => void;
  actions: (entry: T) => ReactNode;
  status: (entry: T) => ReactNode;
  movable: (entry: T) => boolean;
};

type Props<T> = {
  directory: Directory;
  entries: T[];
  busy: boolean;
  editor?: Editor<T>;
  onOpen: (entry: T) => void;
  empty: ReactNode;
};

export function Shelf<T extends { paper: PublicPaper }>({ directory, entries, busy, editor, onOpen, empty }: Props<T>) {
  const { id, path, children } = directory;
  const [dragged, setDragged] = useState<Movable | null>(null);
  const [over, setOver] = useState<FolderId | undefined>();
  const disabled = busy || editor?.offline;
  const visible = entries.filter(entry => entry.paper.folderId === id);
  const parent = path.at(-1)?.parentId ?? null;

  function source(item: Movable, movable = true) {
    if (!editor || disabled || !movable) return {};
    return {
      draggable: true,
      onDragStart(event: DragEvent) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", item.name);
        setDragged(item);
      },
      onDragEnd() { setDragged(null); setOver(undefined); },
    };
  }

  function target(destination: FolderId) {
    if (!editor || !dragged || disabled || dragged.id === destination || id === destination) return {};
    return {
      "data-over": over === destination,
      onDragOver(event: DragEvent) {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setOver(destination);
      },
      onDragLeave(event: DragEvent<HTMLElement>) {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(undefined);
      },
      onDrop(event: DragEvent) {
        event.preventDefault();
        event.stopPropagation();
        setDragged(null);
        setOver(undefined);
        editor.move(dragged, destination);
      },
    };
  }

  function moveButton(item: Movable, movable = true) {
    if (!editor) return null;
    const label = "parentId" in item ? "폴더 이동" : "논문 이동";
    return <button className={styles.iconButton} disabled={disabled || !movable}
      aria-label={label} title={movable ? label : "서버 저장 후 이동할 수 있습니다"}
      onClick={() => editor.choose(item)}><FolderInput size={18} /></button>;
  }

  return (
    <>
      <div className={styles.shelfBar}>
        <div className={styles.path} role="group" aria-label="현재 폴더">
          {id && <button className={styles.up} aria-label="상위 폴더로 이동" title="상위 폴더로 이동"
            disabled={busy} onClick={() => visit(parent)} {...target(parent)}><ArrowUp size={17} /></button>}
          {!id ? <span aria-current="location"><Library size={17} />서재</span> :
            <button disabled={busy} onClick={() => visit(null)} {...target(null)}>서재</button>}
          {path.map(folder => (
            <span key={folder.id} className={styles.crumb}>
              <ChevronRight size={14} />
              {folder.id === id
                ? <span title={folder.name} aria-current="location">{folder.name}</span>
                : <button title={folder.name} disabled={busy} onClick={() => visit(folder.id)}
                    {...target(folder.id)}>{folder.name}</button>}
            </span>
          ))}
        </div>
        {editor?.controls}
      </div>

      {!busy && !children.length && !visible.length && empty}
      <ul key={id ?? "root"} className={styles.list}>
        {children.map(folder => (
          <li key={folder.id} {...source(folder)} {...target(folder.id)}>
            <button className={styles.item} disabled={busy} onClick={() => visit(folder.id)}
              title={folder.name} aria-label={folder.name}>
              <Folder className={styles.folderIcon} size={24} strokeWidth={1.65} />
              <span className={styles.filename}>{folder.name}</span>
              {!editor && <ChevronRight className={styles.chevron} size={18} />}
            </button>
            {editor && <>
              {moveButton(folder)}
              <button className={styles.iconButton} disabled={disabled} aria-label="폴더 이름 변경"
                title="폴더 이름 변경" onClick={() => editor.rename(folder)}><Pencil size={17} /></button>
              <button className={styles.iconButton} disabled={disabled} aria-label="폴더 삭제"
                title="폴더 삭제" onClick={() => editor.remove(folder)}><Trash2 size={17} /></button>
            </>}
          </li>
        ))}
        {visible.map(entry => {
          const { paper } = entry;
          const movable = editor?.movable(entry);
          const size = paper.size < 1024 ** 2
            ? Math.ceil(paper.size / 1024) + " KB" : (paper.size / 1024 ** 2).toFixed(2) + " MB";
          return (
            <li key={paper.id} {...source(paper, movable)}>
              <button className={styles.item} disabled={busy} onClick={() => onOpen(entry)} title={paper.name}>
                <FileText size={24} strokeWidth={1.65} />
                <span>
                  <span className={styles.filename}>{paper.name}</span>
                  <small>{date.format(paper.updatedAt)}　{size}{editor?.status(entry)}</small>
                </span>
                {!editor && <ChevronRight className={styles.chevron} size={18} />}
              </button>
              {moveButton(paper, movable)}
              {editor?.actions(entry)}
            </li>
          );
        })}
      </ul>
    </>
  );
}
