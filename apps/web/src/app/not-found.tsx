import Link from "next/link";
import { EmptyState } from "@hnuu/ui/empty-state";
import { pages } from "@/content/site";

export default function NotFound() {
  return (
    <EmptyState
      title="404"
      message="페이지를 찾을 수 없습니다."
      action={<Link href={pages.home.href}>홈으로 돌아가기</Link>}
    />
  );
}
