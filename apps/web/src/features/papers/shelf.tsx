import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { ArrowUp, ArrowUpDown, ChevronDown, ChevronRight, FileText, Folder, FolderInput, Library, Pencil, Pin, Trash2 } from "lucide-react";
import { visit, type Movable, type useDirectory } from "./folders";
import type { Folder as FolderInfo, FolderId, PublicPaper } from "./model";
import styles from "./paper-room.module.css";

const date = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "short", day: "numeric" });
const sortKey = "paper-read-order";
type SortOrder = "oldest" | "newest";

function savedOrder(): SortOrder {
  try {
    return typeof window !== "undefined" && localStorage.getItem(sortKey) === "oldest" ? "oldest" : "newest";
  } catch {
    return "newest";
  }
}

// The server assigns a permanent sequence at upload. A local-only draft
// follows existing uploads and keeps its original selection time between edits.
function compareUploads(a: PublicPaper, b: PublicPaper) {
  const left = a.uploadOrder ?? Number.MAX_SAFE_INTEGER;
  const right = b.uploadOrder ?? Number.MAX_SAFE_INTEGER;
  return left - right || (a.uploadedAt ?? 0) - (b.uploadedAt ?? 0) || a.id.localeCompare(b.id);
}

type Directory = ReturnType<typeof useDirectory>;

type Editor<T> = {
  offline: boolean;
  controls: ReactNode;
  rename: (folder: FolderInfo) => void;
  remove: (folder: FolderInfo) => void;
  choose: (item: Movable) => void;
  move: (item: Movable, destination: FolderId) => void;
  togglePin: (entry: T) => Promise<void>;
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
  const list = useRef<HTMLUListElement>(null);
  const [order, setOrder] = useState(savedOrder);
  const direction = order === "newest" ? -1 : 1;
  const visible = entries.filter(entry => entry.paper.folderId === id)
    .sort((a, b) => direction * compareUploads(a.paper, b.paper));
  const pinned = visible.filter(entry => entry.paper.pinned);
  const regular = visible.filter(entry => !entry.paper.pinned);

  function changeOrder(value: SortOrder) {
    setOrder(value);
    list.current?.scrollTo(0, 0);
    try {
      localStorage.setItem(sortKey, value);
    } catch {
      // Ordering still works if the browser has disabled storage.
    }
  }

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

  function paperRow(entry: T) {
    const { paper } = entry;
    const movable = editor?.movable(entry);
    const size = paper.size < 1024 ** 2
      ? Math.ceil(paper.size / 1024) + " KB" : (paper.size / 1024 ** 2).toFixed(2) + " MB";
    const label = paper.pinned ? "고정 해제" : "상단 고정";
    return (
      <li key={paper.id} data-pinned={paper.pinned} {...source(paper, movable)}>
        {editor && (
          <button className={styles.pinButton} aria-label={label} aria-pressed={paper.pinned}
            title={movable ? label : "서버 저장 후 고정할 수 있습니다"} disabled={disabled || !movable}
            onClick={async () => {
              await editor.togglePin(entry);
              if (!paper.pinned) list.current?.scrollTo(0, 0);
            }}>
            <Pin size={18} fill={paper.pinned ? "currentColor" : "none"} />
          </button>
        )}
        <button className={styles.item} disabled={busy} onClick={() => onOpen(entry)} title={paper.name}>
          {!editor && (paper.pinned
            ? <Pin className={styles.pinIcon} aria-label="고정됨" size={20} fill="currentColor" />
            : <FileText size={24} strokeWidth={1.65} />)}
          <span>
            <span className={styles.filename}>{paper.name}</span>
            <small className={styles.details}>
              <span>{paper.uploadedAt == null ? "수정 " + date.format(paper.updatedAt) : date.format(paper.uploadedAt)}</span>
              <span>{size}</span>{editor?.status(entry)}
            </small>
          </span>
          {!editor && <ChevronRight className={styles.chevron} size={18} />}
        </button>
        {moveButton(paper, movable)}
        {editor?.actions(entry)}
      </li>
    );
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
        <div className={styles.shelfActions}>
          <label className={styles.sort} title="처음 업로드한 순서로 정렬">
            <ArrowUpDown size={15} />
            <select aria-label="논문 정렬" value={order}
              onChange={event => changeOrder(event.target.value === "oldest" ? "oldest" : "newest")}>
              <option value="newest">최신순</option>
              <option value="oldest">과거순</option>
            </select>
            <ChevronDown size={14} />
          </label>
          {editor?.controls}
        </div>
      </div>

      {!busy && !children.length && !visible.length && empty}
      <ul ref={list} key={id ?? "root"} className={styles.list}>
        {pinned.map(paperRow)}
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
        {regular.map(paperRow)}
      </ul>
    </>
  );
}
