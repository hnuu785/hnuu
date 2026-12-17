import { useEffect, useState, type ReactNode } from "react";
import { BookOpen, ChevronRight, Eye, FileText, LockKeyhole, RefreshCw } from "lucide-react";
import { api, ApiError } from "./api";
import type { PublicPaper } from "./model";
import { Reader } from "./reader";
import styles from "./paper-room.module.css";

const date = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "short", day: "numeric" });

type ItemProps = {
  paper: PublicPaper;
  disabled: boolean;
  onOpen: () => void;
  children?: ReactNode;
  readOnly?: boolean;
};

export function PaperItem({ paper, disabled, onOpen, children, readOnly }: ItemProps) {
  const size = paper.size < 1024 ** 2
    ? Math.ceil(paper.size / 1024) + " KB" : (paper.size / 1024 ** 2).toFixed(2) + " MB";
  return (
    <button className={styles.item} disabled={disabled} onClick={onOpen} title={paper.name}>
      <FileText size={24} strokeWidth={1.65} />
      <span>
        <span className={styles.filename}>{paper.name}</span>
        <small>{date.format(paper.updatedAt)}　{size}{children}</small>
      </span>
      {readOnly && <ChevronRight className={styles.chevron} size={18} />}
    </button>
  );
}

type Props = { checking: boolean; onLogin: () => void };

export function PublicLibrary({ checking, onLogin }: Props) {
  const [papers, setPapers] = useState<PublicPaper[]>([]);
  const [file, setFile] = useState<{ name: string; pdf: Blob } | null>(null);
  const [opening, setOpening] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (checking || !loading) return;
    let active = true;
    api.published().then((rows) => {
      if (active) setPapers(rows);
    }).catch(() => {
      if (active) setError("논문 목록을 불러오지 못했습니다. 서재를 새로고침해 주세요.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [checking, loading]);

  async function open(paper: PublicPaper) {
    setOpening(true);
    setError("");
    try {
      const pdf = await api.publishedFile(paper.id);
      setFile({ name: paper.name, pdf });
    } catch (error) {
      setError(error instanceof ApiError && error.status === 404
        ? "삭제된 논문입니다. 서재를 새로고침해 주세요."
        : "논문을 열지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setOpening(false);
    }
  }

  return (
    <section className={styles.library}>
      <header className={styles.publicTools}>
        <h1>Paper Read</h1>
        <button className={styles.primary} disabled={checking || opening} onClick={onLogin}>
          <LockKeyhole size={16} />편집자 로그인
        </button>
      </header>
      <div className={styles.summary}>
        <Eye size={17} />읽기 전용
        <span role="status">{loading ? "목록을 불러오는 중" : opening ? "PDF를 여는 중" : `논문 ${papers.length}편`}</span>
        <button className={styles.iconButton} disabled={loading || opening} aria-label="서재 새로고침" title="서재 새로고침"
          onClick={() => { setError(""); setLoading(true); }}><RefreshCw size={16} /></button>
      </div>
      {error && <div role="alert" className={styles.alert}>{error}</div>}
      {!loading && !error && papers.length === 0 && (
        <div className={styles.empty}>
          <span className={styles.emblem}><BookOpen size={25} /></span>
          아직 공개된 논문이 없습니다.
        </div>
      )}
      <ul className={styles.list}>
        {papers.map((paper) => (
          <li key={paper.id}>
            <PaperItem paper={paper} readOnly disabled={loading || opening} onOpen={() => open(paper)} />
          </li>
        ))}
      </ul>
      {file && <Reader file={file} readOnly onClose={() => setFile(null)} />}
    </section>
  );
}
