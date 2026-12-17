import { EmptyState } from "@hnuu/ui/empty-state";
import { pages } from "@/content/site";

export const metadata = { title: pages.paperRead.title };

export default function PaperRead() {
  return <EmptyState title={pages.paperRead.title} message={pages.paperRead.message} />;
}
