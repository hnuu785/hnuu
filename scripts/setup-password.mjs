import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";

// This file is local to Wrangler. Never send the password to Next.js or log it.
const path = new URL("../.dev.vars", import.meta.url);
if (!existsSync(path)) {
  const password = randomBytes(24).toString("base64url");
  writeFileSync(path, `PAPER_PASSWORD=${password}\n`, { flag: "wx", mode: 0o600 });
  console.info("Paper Read 초기 비밀번호를 .dev.vars에 저장했습니다.");
}
