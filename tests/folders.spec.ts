import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { expect, test } from "@playwright/test";

test.use({ trace: "off", video: "off" });

type Library = {
  folders: { id: string; name: string; parentId: string | null }[];
  papers: { id: string; name: string; folderId: string | null; version?: number }[];
};

test("논문 이동은 주석을 보존하고 확인한 폴더와 내용만 함께 삭제한다", async ({
  page, request, baseURL,
}, info) => {
  const origin = new URL(baseURL || "about:blank").origin;
  test.skip(info.project.name !== "desktop" ||
    !["http://127.0.0.1:3000", "http://localhost:3000"].includes(origin), "로컬 데스크톱 전용");

  const token = randomUUID();
  const filename = `${token}.pdf`;
  await page.setContent(`<p>${token}</p>`);
  const original = await page.pdf();
  const id = createHash("sha256").update(original).digest("hex");
  const paper = `/api/papers/${id}`;
  const changes = Buffer.from("\n% 저장한 주석 데이터\n");
  const { PAPER_PASSWORD } = parseEnv(readFileSync(".dev.vars", "utf8"));
  if (!PAPER_PASSWORD) throw new Error("로컬 서재 비밀번호 설정을 확인하세요.");
  const options = { headers: { Origin: origin, "X-Paper-Request": "1" }, maxRedirects: 0 };
  const login = await request.post("/api/session", { ...options, data: { password: PAPER_PASSWORD } });
  expect(login.status()).toBe(200);

  // The browser context has no editor cookies.
  const guest = page.request;
  const created: string[] = [];
  async function library(publicView = false): Promise<Library> {
    const response = publicView ? await guest.get("/api/public/library") : await request.get("/api/library");
    expect(response.status()).toBe(200);
    return response.json();
  }
  async function create(name: string, parentId: string | null) {
    const response = await request.post("/api/folders", { ...options, data: { name, parentId } });
    expect(response.status()).toBe(200);
    const folder: Library["folders"][number] = await response.json();
    expect(folder).toMatchObject({ name, parentId });
    created.push(folder.id);
    return folder.id;
  }
  async function checkPaper(folderId: string | null) {
    const entry = (await library()).papers.find(item => item.id === id);
    expect(entry).toMatchObject({ folderId, version: 2 });
    const published = (await library(true)).papers.find(item => item.id === id);
    expect(published).toMatchObject({ folderId, size: original.length + changes.length });
    expect(published).not.toHaveProperty("version");
  }

  try {
    const parent = await create(`상위-${token}`, null);
    const child = await create(`하위-${token}`, parent);
    const leafName = `논문-${token}`;
    const leaf = await create(leafName, child);
    const folder = `/api/folders/${child}`;
    const duplicate = { name: `하위-${token}`, parentId: parent };
    expect((await request.post("/api/folders", { ...options, data: duplicate })).status()).toBe(409);
    expect((await request.patch(folder, { ...options, data: { parentId: leaf } })).status()).toBe(400);
    const name = `변경-${token}`;
    expect((await request.patch(folder, { ...options, data: { name } })).status()).toBe(200);
    for (const parentId of [null, parent]) {
      expect((await request.patch(folder, { ...options, data: { parentId } })).status()).toBe(200);
      expect((await library(true)).folders.find(f => f.id === child)).toMatchObject({ name, parentId });
    }

    expect((await request.put(paper, { ...options, data: original, headers: {
      ...options.headers, "X-Paper-Name": filename, "X-Paper-Folder": leaf, "If-Match": "0",
    } })).status()).toBe(200);
    expect((await request.put(`${paper}/changes`, { ...options, data: changes, headers: {
      ...options.headers, "X-Paper-Mode": "append", "If-Match": "1",
    } })).status()).toBe(200);
    await checkPaper(leaf);
    const snapshot = {
      confirm: true,
      folders: [{ id: leaf, name: leafName, parentId: child }, { id: child, name, parentId: parent }],
      papers: [{ id, folderId: leaf, version: 2 }],
    };
    expect((await guest.post("/api/folders", { ...options, data: duplicate })).status()).toBe(401);
    expect((await guest.patch(paper, { ...options, data: { folderId: null } })).status()).toBe(401);
    expect((await guest.delete(folder, { ...options, data: snapshot })).status()).toBe(401);
    expect((await request.delete(folder, options)).status()).toBe(400);
    for (const folderId of [null, leaf]) {
      expect((await request.patch(paper, { ...options, data: { folderId } })).status()).toBe(200);
      if (folderId === null) {
        expect((await request.delete(folder, { ...options, data: snapshot })).status()).toBe(409);
      }
      await checkPaper(folderId);
    }
    const published = await guest.get(`/api/public/papers/${id}`);
    expect((await published.body()).equals(Buffer.concat([original, changes]))).toBe(true);
    expect((await request.delete(folder, { ...options, data: snapshot })).status()).toBe(200);
    const { folders, papers } = await library(true);
    expect(folders.some(f => f.id === parent)).toBe(true);
    expect(folders.some(f => f.id === child || f.id === leaf)).toBe(false);
    expect(papers.some(p => p.id === id)).toBe(false);
    expect((await request.get(`${paper}/changes`)).status()).toBe(404);
    expect((await guest.get(`/api/public/papers/${id}`)).status()).toBe(404);
  } finally {
    const { folders, papers } = await library();
    const saved = papers.find(item => item.id === id && item.name === filename);
    if (saved) {
      const headers = { ...options.headers, "If-Match": String(saved.version) };
      expect((await request.delete(paper, { ...options, headers })).status()).toBe(200);
    }
    for (const folderId of created.reverse()) {
      const folder = folders.find(f => f.id === folderId && f.name.endsWith(token));
      if (!folder) continue;
      const data = { confirm: true, folders: [folder], papers: [] };
      expect((await request.delete(`/api/folders/${folderId}`, { ...options, data })).status()).toBe(200);
    }
  }
});
