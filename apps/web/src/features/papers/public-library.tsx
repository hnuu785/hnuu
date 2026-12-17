import { useEffect, useState } from "react";
import { BookOpen, Eye, LockKeyhole, RefreshCw } from "lucide-react";
import { api, ApiError } from "./api";
import { useDirectory } from "./folders";
import { Shelf } from "./shelf";
import type { Listing, PublicPaper } from "./model";
import { Reader } from "./reader";
import styles from "./paper-room.module.css";

type Props = { checking: boolean; onLogin: () => void };

export function PublicLibrary({ checking, onLogin }: Props) {
  const [{ folders, papers }, setListing] = useState<Listing<PublicPaper>>({ folders: [], papers: [] });
  const directory = useDirectory(folders);
  const [file, setFile] = useState<{ name: string; pdf: Blob } | null>(null);
  const [opening, setOpening] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (checking || !loading) return;
    let active = true;
    api.published().then((rows) => {
      if (active) setListing(rows);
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
        <span role="status">{loading ? "목록을 불러오는 중" : opening ? "PDF를 여는 중" : `전체 논문 ${papers.length}편`}</span>
        <button className={styles.iconButton} disabled={loading || opening} aria-label="서재 새로고침" title="서재 새로고침"
          onClick={() => { setError(""); setLoading(true); }}><RefreshCw size={16} /></button>
      </div>
      {error && <div role="alert" className={styles.alert}>{error}</div>}
      <Shelf directory={directory} entries={papers.map(paper => ({ paper }))} busy={checking || loading || opening}
        onOpen={({ paper }) => open(paper)} empty={!error && (
          <div className={styles.empty}>
            <span className={styles.emblem}><BookOpen size={25} /></span>
            {directory.id ? "폴더가 비어 있습니다." : "아직 공개된 논문이 없습니다."}
          </div>
        )} />
      {file && <Reader file={file} readOnly onClose={() => setFile(null)} />}
    </section>
  );
}
