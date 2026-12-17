import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { expect, test, type Locator, type Page } from "@playwright/test";

test.use({ trace: "off", video: "off" });

const button = (scope: Page | Locator, name: string) => scope.getByRole("button", { name, exact: true });
const row = (page: Page, name: string) => page.locator("li").filter({ has: button(page, name) });

test("편집자는 폴더를 만들고 옮기고 삭제하며 방문자는 같은 구조를 열람한다", async ({
  page, browser, baseURL, isMobile,
}) => {
  const origin = new URL(baseURL || "about:blank").origin;
  test.skip(!["http://127.0.0.1:3000", "http://localhost:3000"].includes(origin), "로컬 서재 전용");

  const token = randomUUID();
  const parent = `연구-${token}`;
  const child = `임시-${token}`;
  const renamed = `읽을 논문-${token}`;
  const dialog = page.getByRole("dialog");
  const headers = { Origin: origin, "X-Paper-Request": "1" };
  const { PAPER_PASSWORD } = parseEnv(readFileSync(".dev.vars", "utf8"));
  if (!PAPER_PASSWORD) throw new Error("로컬 서재 비밀번호 설정을 확인하세요.");
  const login = await page.request.post("/api/session", {
    headers, maxRedirects: 0, data: { password: PAPER_PASSWORD },
  });
  expect(login.status()).toBe(200);
  await page.goto("/paper-read/");

  async function setName(name: string, previous?: string) {
    if (previous) await button(row(page, previous), "폴더 이름 변경").click();
    else await button(page, "새 폴더").click();
    await dialog.getByRole("textbox", { name: "폴더 이름" }).fill(name);
    await button(dialog, previous ? "변경" : "만들기").click();
    await expect(row(page, name)).toBeVisible();
  }

  async function move(destination: string) {
    await button(row(page, renamed), "폴더 이동").click();
    await dialog.getByRole("radio", { name: destination, exact: true }).check();
    await button(dialog, "이동").click();
    await expect(dialog).toBeHidden();
    await expect(row(page, renamed)).toHaveCount(0);
  }

  try {
    await setName(parent);
    await button(page, parent).click();
    await setName(child);
    await page.reload();
    await setName(renamed, child);
    await move("서재");
    await button(page, "서재").click();
    await move(parent);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    const guest = await browser.newPage({ baseURL: origin, viewport: page.viewportSize(), isMobile });
    try {
      await guest.goto("/paper-read/");
      await button(guest, parent).click();
      await expect(row(guest, renamed)).toBeVisible();
      await expect(guest.getByRole("button", { name: /새 폴더|폴더 이동|폴더 이름 변경|폴더 삭제/ })).toHaveCount(0);
    } finally {
      await guest.close();
    }

    const remove = button(row(page, parent), "폴더 삭제");
    await remove.click();
    await expect(dialog).toContainText("폴더 안에 있는 파일을 전부 삭제하시겠습니까?");
    await button(dialog, "취소").click();
    await button(page, parent).click();
    await expect(row(page, renamed)).toBeVisible();
    await button(page, "서재").click();
    await remove.click();
    await button(dialog, "모두 삭제").click();
    await expect(dialog).toBeHidden();
    await expect(row(page, parent)).toHaveCount(0);
  } finally {
    // Only delete known test folders. A different subtree or any paper must fail the snapshot check.
    type Folder = { id: string; name: string; parentId: string | null };
    const response = await page.request.get("/api/library", { maxRedirects: 0 });
    const { folders }: { folders: Folder[] } = await response.json();
    const ours = folders.filter(f => [parent, child, renamed].includes(f.name));
    for (const root of ours.filter(f => f.parentId === null)) {
      const subtree = ours.filter(f => f.id === root.id || f.parentId === root.id);
      const cleanup = await page.request.delete(`/api/folders/${root.id}`, {
        headers, maxRedirects: 0, data: { confirm: true, folders: subtree, papers: [] },
      });
      expect(cleanup.status()).toBe(200);
    }
  }
});
