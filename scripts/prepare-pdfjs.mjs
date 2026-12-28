import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { unzipSync } from "fflate";

// Mozilla's generic release includes the complete viewer and its localization files.
const version = "6.5.438";
const sha256 = "fcbe9ba21d9911843e3502adc178a7f549a524a4055f887bedc942e5490c6ba1";
const file = `pdfjs-${version}-dist.zip`;
const url = `https://github.com/mozilla/pdf.js/releases/download/v${version}/${file}`;
const root = resolve(import.meta.dirname, "..");
const cache = join(root, "node_modules", ".cache", "pdfjs", file);
const output = join(root, "apps", "web", "public", "pdfjs");

function verified(data) {
  return createHash("sha256").update(data).digest("hex") === sha256;
}

async function loadPdfJsZip() {
  if (existsSync(cache)) {
    const bytes = readFileSync(cache);
    if (verified(bytes)) return bytes;
  }

  const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error(`PDF.js 다운로드 실패 (HTTP ${response.status})`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!verified(bytes)) throw new Error("PDF.js 배포 파일의 SHA-256 검증에 실패했습니다.");
  mkdirSync(dirname(cache), { recursive: true });
  writeFileSync(cache, bytes);
  return bytes;
}

const entries = unzipSync(await loadPdfJsZip(), {
  filter: ({ name }) => !name.endsWith("/") && !/\.(map|pdf)$/i.test(name),
});

// PDF.js can focus a link's text layer much later, when zooming or returning.
// Keep keyboard focus on the destination without scrolling away from the restored view.
const viewer = "web/viewer.mjs";
const source = Buffer.from(entries[viewer]).toString("utf8");
const focus = "evt.source.textLayer.div.focus();";
if (!source.includes(focus)) throw new Error("PDF.js 링크 이동 시 포커스 처리를 확인하세요.");
entries[viewer] = Buffer.from(source.replace(focus,
  "/* Modified by hnuu: preserve the reading position. */\n" +
  "        if (this.page === pageNumber) evt.source.textLayer.div.focus({ preventScroll: true });"
));

for (const [name, bytes] of Object.entries(entries)) {
  const target = resolve(output, name);
  if (!target.startsWith(output + sep)) throw new Error(`잘못된 PDF.js 파일 경로 ${name}`);
  if (existsSync(target) && readFileSync(target).equals(bytes)) continue;
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, bytes);
}
