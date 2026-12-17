import { EmptyState } from "@hnuu/ui/empty-state";
import { pages } from "@/content/site";

export const metadata = { title: pages.archive.title };

export default function Archive() {
  return <EmptyState title={pages.archive.title} message={pages.archive.message} />;
}
