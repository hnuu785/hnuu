import { expect, test } from "@playwright/test";

test("그림과 참고문헌을 차례로 열면 읽던 위치와 배율로 한 단계씩 돌아간다", async ({ page }) => {
  // Give Chromium a document URL so it prints the fragment links as PDF destinations.
  await page.route("**/paper-fixture", route => route.fulfill({
    contentType: "text/html",
    body: `
      <style>
        @page { size: A4 }
        @page wide { size: A4 landscape }
        #reference { page: wide }
        section { break-before: page }
        body { font-size: 24px }
      </style>
      <main style="padding-top: 400px">See <a href="#figure">Fig. 4</a></main>
      <section id="figure">Figure 4. <a href="#reference">[12]</a></section>
      <section id="reference">References</section>
      <section>Appendix</section>`,
  }));
  await page.goto("/paper-fixture");
  const pdf = await page.pdf({ preferCSSPageSize: true });
  const paper = {
    id: "1".repeat(64), name: "links.pdf", folderId: null, size: pdf.length,
    uploadedAt: 1, updatedAt: 1, uploadOrder: 1, pinned: false,
  };
  await page.route("**/api/session", route => route.fulfill({ json: { authenticated: false } }));
  await page.route("**/api/public/library", route => route.fulfill({ json: { folders: [], papers: [paper] } }));
  await page.route(`**/api/public/papers/${paper.id}`, route => route.fulfill({ contentType: "application/pdf", body: pdf }));
  await page.goto("/paper-read/");
  await page.getByRole("button", { name: paper.name }).click();

  const reader = page.frameLocator('iframe[title="논문 PDF"]');
  const back = page.getByRole("button", { name: "읽던 곳으로 돌아가기" });
  const link = (n: number) => reader.locator(`.page[data-page-number="${n}"] .linkAnnotation[data-internal-link] a`);
  const container = reader.locator("#viewerContainer");
  const top = () => container.evaluate(el => el.scrollTop);
  const left = () => container.evaluate(el => el.scrollLeft);
  const width = () => reader.locator(".page").first().evaluate(el => el.clientWidth);
  await expect(link(1)).toBeVisible();
  await container.evaluate(el => el.scrollTop = 80);
  await expect.poll(top).toBe(80);
  await expect(back).toBeHidden();
  const originalWidth = await width();
  await link(1).click();
  await expect(back).toBeVisible();
  await expect.poll(top).toBeGreaterThan(300);
  await expect(link(2)).toBeInViewport();
  const figureTop = await top();
  const figureLeft = await left();
  await link(2).click();
  await expect.poll(top).toBeGreaterThan(figureTop + 150);
  await reader.locator("#zoomInButton").click();
  await expect.poll(width).toBeGreaterThan(originalWidth);

  await back.click();
  await expect.poll(width).toBe(originalWidth);
  // A late focus on a re-rendered text layer must not scroll the page again.
  await expect(reader.locator('.page[data-page-number="2"] .textLayer span').first()).toBeVisible();
  await expect(link(2)).toBeInViewport();
  await expect.poll(left).toBe(figureLeft);
  await expect.poll(async () => Math.abs(await top() - figureTop)).toBeLessThanOrEqual(2);
  await back.click();
  await expect(link(1)).toBeInViewport();
  await expect.poll(left).toBe(0);
  await expect.poll(async () => Math.abs(await top() - 80)).toBeLessThanOrEqual(2);
  await expect(back).toBeHidden();
});
