import { expect, test } from "@playwright/test";

test("방문자는 공개 서재를 볼 수 있고 편집 기능은 로그인해야 쓸 수 있다", async ({ page, request }) => {
  await page.goto("/paper-read/");
  await expect(page.getByRole("heading", { level: 1, name: "Paper Read" })).toBeVisible();
  const login = page.getByRole("button", { name: "편집자 로그인" });
  await expect(login).toBeEnabled();
  await expect(page.locator('input[type="password"]')).toBeHidden();
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: /PDF 추가|논문 삭제|새 폴더|폴더 삭제|폴더 이동|논문 이동|상단 고정|고정 해제/ })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "논문 정렬" })).toBeVisible();

  const list = await request.get("/api/public/library");
  expect(list.status()).toBe(200);
  const { folders, papers } = await list.json();
  // Only report schema validity, never document names or identifiers.
  expect(Array.isArray(folders) && folders.every(entry =>
    entry && Object.keys(entry).sort().join(",") === "id,name,parentId"
  )).toBe(true);
  expect(Array.isArray(papers) && papers.every(entry =>
    entry && Object.keys(entry).sort().join(",") === "folderId,id,name,pinned,size,updatedAt,uploadOrder,uploadedAt"
      && typeof entry.pinned === "boolean" && Number.isSafeInteger(entry.uploadOrder)
      && (entry.uploadedAt === null || Number.isSafeInteger(entry.uploadedAt))
  )).toBe(true);
  const id = "0".repeat(64);
  for (const path of ["/api/library", "/api/papers", `/api/papers/${id}`, `/api/papers/${id}/changes`]) {
    const response = await request.get(path);
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
  await login.click();
  await expect(page.locator('input[type="password"]')).toBeVisible();
  await expect(page.getByRole("button", { name: "서재 열기" })).toBeEnabled();
});

test("홈 소개와 메뉴 이동, 새로고침 후의 화면을 확인한다", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation");
  await expect(nav.getByRole("link")).toHaveText(["Home", "Paper Read"]);
  const main = page.getByRole("main");
  await expect(main).toContainText("안녕하세요, hnuu입니다.");
  await expect(main).toContainText("이곳은 저의 작은 기록 공간입니다.");
  const background = page.locator("picture img");
  await expect.poll(() => background.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  const activeLink = nav.locator('[aria-current="page"]');
  await expect(activeLink).toHaveAccessibleName("Home");

  for (const [name, path, heading] of [
    ["Paper Read", "/paper-read/", "Paper Read"],
    ["Home", "/", "hnuu"],
  ]) {
    const link = nav.getByRole("link", { name, exact: true });
    await expect(link).toHaveAttribute("href", path);
    await link.click();
    await expect(page).toHaveURL(path);
    await expect(link).toHaveAttribute("aria-current", "page");
    await page.reload();
    const title = main.getByRole("heading", { level: 1 });
    await expect(title).toBeVisible();
    await expect(title).toHaveAccessibleName(heading);
    await expect(activeLink).toHaveAccessibleName(name);

    const overflow = await page.evaluate(async () => {
      await document.fonts.ready;
      const root = document.documentElement;
      return root.scrollWidth - root.clientWidth;
    });
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});
