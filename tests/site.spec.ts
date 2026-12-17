import { expect, test } from "@playwright/test";

test("로그인하지 않은 방문자는 서재 목록과 파일을 읽을 수 없다", async ({ page, request }) => {
  await page.goto("/paper-read/");
  await expect(page.getByRole("button", { name: "서재 열기" })).toBeEnabled();
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  const id = "0".repeat(64);
  for (const path of ["/api/papers", `/api/papers/${id}`, `/api/papers/${id}/changes`]) {
    const response = await request.get(path);
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
});

test("홈 소개와 메뉴 이동, 새로고침 후의 화면을 확인한다", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation");
  const main = page.getByRole("main");
  await expect(main).toContainText("안녕하세요, hnuu입니다.");
  await expect(main).toContainText("이곳은 저의 작은 기록 공간입니다.");
  const background = page.locator("picture img");
  await expect.poll(() => background.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  const activeLink = nav.locator('[aria-current="page"]');
  await expect(activeLink).toHaveAccessibleName("Home");

  for (const [name, path, heading] of [
    ["Archive", "/archive/", "Archive"],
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
