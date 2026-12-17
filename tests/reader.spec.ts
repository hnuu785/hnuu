import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { expect, test, type Page } from "@playwright/test";

test.use({ trace: "off", video: "off" });

const sentence = "Selecting this sentence";
const comment = "형광펜과 함께 저장한 한글 메모";
const reader = (page: Page) => page.frameLocator('iframe[title="논문 PDF"]');
const line = (page: Page) => reader(page).locator(".textLayer span:not(.markedContent)").filter({ hasText: "Selecting" }).first();

async function login(page: Page, origin: string) {
  await page.goto("/paper-read/");
  await expect(page).toHaveURL(origin + "/paper-read/");
  const { PAPER_PASSWORD } = parseEnv(readFileSync(".dev.vars", "utf8"));
  if (!PAPER_PASSWORD) throw new Error("로컬 서재 비밀번호 설정을 확인하세요.");
  await page.locator('input[type="password"]').focus();
  await page.keyboard.insertText(PAPER_PASSWORD);
  await page.getByRole("button", { name: "서재 열기" }).click();
  await expect(page.locator('input[type="file"]')).toBeEnabled();
}

async function checkAnnotations(page: Page, name: string) {
  await page.getByRole("button", { name }).click();
  await expect(line(page)).toBeVisible();
  const notes = await line(page).evaluate(async () => {
    type Annotation = { subtype: string; contentsObj?: { str: string } };
    type PdfDocument = { getPage(n: number): Promise<{ getAnnotations(): Promise<Annotation[]> }> };
    const viewer = window as typeof window & { PDFViewerApplication: { pdfDocument: PdfDocument } };
    const firstPage = await viewer.PDFViewerApplication.pdfDocument.getPage(1);
    return (await firstPage.getAnnotations())
      .filter(note => note.subtype === "Highlight")
      .map(note => note.contentsObj?.str);
  });
  expect(notes).toContain(comment);
}

test("논문에 그은 형광펜과 한글 주석이 새로고침 뒤와 다른 브라우저에서도 남는다", async ({
  page, browser, baseURL,
}, info) => {
  const origin = new URL(baseURL || "about:blank").origin;
  test.skip(info.project.name !== "desktop" ||
    !["http://127.0.0.1:3000", "http://localhost:3000"].includes(origin), "로컬 데스크톱 전용");

  const token = randomUUID();
  const name = `reader-${token}.pdf`;
  await page.setContent(`
    <style>body { margin: 48pt } main { display: grid; grid-template-columns: 1fr 1fr }</style>
    <h1>Reading test</h1>
    <main><section><p>${sentence}</p><p>Methods and data</p></section>
    <section><p>Results and discussion</p><p>Conclusions</p></section></main>
    <footer>${token}</footer>`);
  const buffer = await page.pdf({ format: "A4" });
  const id = createHash("sha256").update(buffer).digest("hex");
  const path = `/api/papers/${id}`;
  const saved = () => page.waitForResponse(response =>
    response.request().method() === "PUT" && new URL(response.url()).pathname === path + "/changes");

  await login(page, origin);
  try {
    await page.locator('input[type="file"]').setInputFiles({ name, mimeType: "application/pdf", buffer });
    const frame = reader(page);
    await expect(frame.locator(".textLayer").first()).toBeVisible();
    await expect(line(page)).toBeVisible();
    const box = await line(page).boundingBox();
    const end = await frame.locator(".textLayer span:not(.markedContent)").filter({ hasText: "sentence" }).first().boundingBox();
    if (!box || !end) throw new Error("선택할 문장이 보이지 않습니다.");
    const y = box.y + box.height / 2;
    async function drag(from: number, to: number) {
      await page.mouse.move(from, y);
      await page.mouse.down();
      await page.mouse.move(to, y, { steps: 12 });
    }
    await drag(box.x + 1, end.x + end.width - 1);
    await page.mouse.up();
    const selected = await line(page).evaluate(() => window.getSelection()?.toString());
    expect(selected).toMatch(/Selecting[\s\S]*sentence/);
    await page.mouse.click(box.x, y - box.height);
    await frame.locator("#editorHighlightButton").click();
    await drag(box.x + 1, end.x + end.width - 1);
    const [highlight] = await Promise.all([saved(), page.mouse.up()]);
    expect(highlight.ok()).toBe(true);
    await frame.locator(".annotationEditorLayer button.comment:visible").click();
    await frame.locator("#commentManagerTextInput").fill(comment);
    await page.context().setOffline(true);
    await frame.locator("#commentManagerSaveButton").click();
    await expect(page.getByRole("status", { name: "이 기기에만 저장됨" })).toBeVisible();
    const [note] = await Promise.all([saved(), page.context().setOffline(false)]);
    expect(note.ok()).toBe(true);
    const [file] = await Promise.all([
      page.waitForEvent("download"), page.getByRole("button", { name: "주석 포함 PDF 다운로드" }).click(),
    ]);
    const annotated = readFileSync(await file.path());
    expect(annotated.subarray(0, buffer.length).equals(buffer)).toBe(true);
    expect(annotated.includes("/Highlight")).toBe(true);

    await page.getByRole("button", { name: "서재로 돌아가기" }).click();
    await page.reload();
    await checkAnnotations(page, name);

    const fresh = await browser.newContext({ baseURL: origin });
    try {
      const other = await fresh.newPage();
      await login(other, origin);
      await checkAnnotations(other, name);
    } finally {
      await fresh.close();
    }
  } finally {
    await page.context().setOffline(false);
    const response = await page.request.get("/api/papers");
    const papers: { id: string; name: string; version: number }[] = await response.json();
    const paper = papers.find(item => item.id === id && item.name === name);
    if (paper) {
      const deleted = await page.request.delete(path, {
        headers: { Origin: origin, "X-Paper-Request": "1", "If-Match": String(paper.version) },
      });
      expect(deleted.ok()).toBe(true);
    }
  }
});
