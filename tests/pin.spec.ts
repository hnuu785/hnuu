import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { expect, test } from "@playwright/test";

test.use({ trace: "off", video: "off" });

test("논문은 주석을 수정해도 업로드순으로 정렬되고 고정한 논문은 방문자에게도 먼저 보인다", async ({
  page, request, baseURL, browser, isMobile,
}) => {
  const origin = new URL(baseURL || "about:blank").origin;
  test.skip(!["http://127.0.0.1:3000", "http://localhost:3000"].includes(origin), "로컬 서재 전용");

  const { PAPER_PASSWORD } = parseEnv(readFileSync(".dev.vars", "utf8"));
  if (!PAPER_PASSWORD) throw new Error("로컬 서재 비밀번호 설정을 확인하세요.");
  const options = { headers: { Origin: origin, "X-Paper-Request": "1" }, maxRedirects: 0 };
  const editor = page.request;
  const login = await editor.post("/api/session", { ...options, data: { password: PAPER_PASSWORD } });
  expect(login.status()).toBe(200);
  const token = randomUUID();
  const created = await editor.post("/api/folders", {
    ...options, data: { name: `정렬-${token}`, parentId: null },
  });
  expect(created.status()).toBe(200);
  const folder = await created.json();
  const folders = [folder];
  type RecordInfo = { id: string; folderId: string; version: number; updatedAt: number; uploadedAt: number };
  const papers: RecordInfo[] = [];
  const oldest = "beta.pdf", middle = "gamma.pdf", newest = "alpha.pdf";
  const rows = page.getByRole("listitem");
  const sort = page.getByRole("combobox", { name: "논문 정렬" });
  const toggle = (file: string, action: string) => rows.filter({ hasText: file })
    .getByRole("button", { name: action, exact: true }).click();

  try {
    for (const name of [oldest, middle, newest]) {
      await page.setContent(`<p>${token} ${name}</p>`);
      const data = await page.pdf();
      const id = createHash("sha256").update(data).digest("hex");
      const headers = { ...options.headers, "X-Paper-Name": name, "X-Paper-Folder": folder.id, "If-Match": "0" };
      const response = await editor.put(`/api/papers/${id}`, { ...options, headers, data });
      expect(response.status()).toBe(200);
      const { updatedAt, uploadedAt, version, pinned } = await response.json();
      papers.push({ id, folderId: folder.id, version, updatedAt, uploadedAt });
      expect(pinned).toBe(false);
    }

    // The first upload now has the most recent annotation revision.
    const first = papers[0];
    const saved = await editor.put(`/api/papers/${first.id}/changes`, {
      ...options, data: Buffer.from("\n% annotation revision\n"),
      headers: { ...options.headers, "X-Paper-Mode": "append", "If-Match": String(first.version) },
    });
    expect(saved.status()).toBe(200);
    const revision = await saved.json();
    first.version = revision.version;
    first.updatedAt = revision.updatedAt;
    expect(first.updatedAt).toBeGreaterThan(papers[2].updatedAt);
    expect(first.uploadedAt).toBeLessThan(papers[1].uploadedAt);
    expect(revision).toMatchObject({ uploadedAt: first.uploadedAt, pinned: false });

    // The isolated request fixture has no editor cookies.
    const blocked = await request.put(`/api/papers/${first.id}/pin`, { ...options, data: { pinned: true } });
    expect(blocked.status()).toBe(401);
    await page.goto(`/paper-read/#folder=${folder.id}`);
    await expect(rows).toContainText([newest, middle, oldest]);
    await sort.selectOption({ label: "과거순" });
    await expect(rows).toContainText([oldest, middle, newest]);
    await toggle(newest, "상단 고정");
    await expect(rows).toContainText([newest, oldest, middle]);
    await toggle(oldest, "상단 고정");
    await expect(rows).toContainText([oldest, newest, middle]);
    await page.reload();
    await expect(sort.locator("option:checked")).toHaveText("과거순");
    await expect(rows).toContainText([oldest, newest, middle]);
    const unpin = await request.put(`/api/papers/${first.id}/pin`, { ...options, data: { pinned: false } });
    expect(unpin.status()).toBe(401);

    const guest = await browser.newPage({ viewport: page.viewportSize(), isMobile });
    try {
      await guest.goto(page.url());
      const publicRows = guest.getByRole("listitem");
      await expect(publicRows).toContainText([newest, oldest, middle]);
      await expect(guest.getByRole("button", { name: /^(상단 고정|고정 해제)$/ })).toHaveCount(0);
      await guest.getByRole("combobox", { name: "논문 정렬" }).selectOption({ label: "과거순" });
      await expect(publicRows).toContainText([oldest, newest, middle]);
    } finally {
      await guest.close();
    }
    await sort.selectOption({ label: "최신순" });
    await expect(rows).toContainText([newest, oldest, middle]);
    await toggle(oldest, "고정 해제");
    await expect(rows).toContainText([newest, middle, oldest]);

    const child = await editor.post("/api/folders", { ...options, data: { name: "하위 폴더", parentId: folder.id } });
    expect(child.status()).toBe(200);
    folders.push(await child.json());
    await page.reload();
    await expect(rows).toContainText([newest, "하위 폴더", middle, oldest]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    const { papers: after }: { papers: RecordInfo[] } = await (await editor.get("/api/library")).json();
    for (const paper of papers) {
      expect(after.find(item => item.id === paper.id)).toMatchObject({ ...paper, pinned: paper.id === papers[2].id });
    }
  } finally {
    // Server-side snapshot matching limits cleanup to the generated test data.
    const data = { confirm: true, folders, papers };
    const cleanup = await editor.delete(`/api/folders/${folder.id}`, { ...options, data });
    expect(cleanup.status()).toBe(200);
  }
});
