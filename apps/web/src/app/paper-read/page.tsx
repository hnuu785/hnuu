import { pages } from "@/content/site";
import { PaperRoom } from "@/features/papers/paper-room";

export const metadata = { title: pages.paperRead.title, robots: { index: false } };

export default function PaperRead() {
  return <PaperRoom />;
}
