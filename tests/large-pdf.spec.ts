import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { expect, test } from "@playwright/test";

test.use({ trace: "off", video: "off" });

test("100 MiB PDF를 저장하고 주석 추가로 한도를 넘으면 마지막 저장본을 유지한다", async ({
  page, baseURL,
}, info) => {
  const origin = new URL(baseURL || "about:blank").origin;
  test.skip(info.project.name !== "desktop" ||
    !["http://127.0.0.1:3000", "http://localhost:3000"].includes(origin), "로컬 데스크톱 전용");
  test.setTimeout(120_000);

  const name = `large-${randomUUID()}.pdf`;
  await page.setContent(`<p>${name}</p>`);
  const pdf = await page.pdf();
  // Insert whitespace before startxref so the original cross-reference offsets stay valid.
  const split = pdf.lastIndexOf("startxref");
  expect(split).toBeGreaterThan(0);
  const block = new Blob([new Uint8Array(1024 * 1024).fill(32)]);
  const original = new Blob([
    Uint8Array.from(pdf.subarray(0, split)), ...Array(99).fill(block),
    block.slice(pdf.length), Uint8Array.from(pdf.subarray(split)),
  ], { type: "application/pdf" });
  expect(original.size).toBe(100 * 1024 * 1024);
  async function hash(stream: ReadableStream<Uint8Array>) {
    const digest = createHash("sha256");
    await stream.pipeTo(new WritableStream({ write(bytes) { digest.update(bytes); } }));
    return digest.digest("hex");
  }
  const id = await hash(original.stream());
  const path = `${origin}/api/papers/${id}`;

  const { PAPER_PASSWORD } = parseEnv(readFileSync(".dev.vars", "utf8"));
  const headers = { Origin: origin, "X-Paper-Request": "1" };
  const login = await fetch(`${origin}/api/session`, {
    method: "POST", redirect: "error", headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ password: PAPER_PASSWORD }),
  });
  expect(login.status).toBe(200);
  const auth = { ...headers, Cookie: login.headers.get("set-cookie")!.split(";")[0] };
  const created = await fetch(path, {
    method: "PUT", redirect: "error", body: original,
    headers: { ...auth, "If-Match": "0", "X-Paper-Name": name },
  });
  expect(created.status).toBe(200);
  try {
    expect(await created.json()).toMatchObject({ id, size: original.size, version: 1 });
    const save = (version: string, mode: string, body: Blob) => fetch(path + "/changes", {
      method: "PUT", redirect: "error", body,
      headers: { ...auth, "If-Match": version, "X-Paper-Mode": mode },
    });
    const edited = new Blob([original.slice(0, split), "\n", original.slice(split + 1)]);
    expect((await save("1", "full", edited)).status).toBe(200);
    expect((await save("2", "append", new Blob([" "]))).status).toBe(413);
    const saved = await fetch(`${origin}/api/public/papers/${id}`);
    expect(saved.status).toBe(200);
    expect(await hash(saved.body!)).toBe(await hash(edited.stream()));
  } finally {
    const papers: { id: string; name: string; version: number }[] =
      await (await fetch(`${origin}/api/papers`, { headers: auth, redirect: "error" })).json();
    const paper = papers.find(row => row.id === id && row.name === name);
    if (paper) {
      const removed = await fetch(path, {
        method: "DELETE", redirect: "error", headers: { ...auth, "If-Match": String(paper.version) },
      });
      expect(removed.status).toBe(200);
    }
  }
});
