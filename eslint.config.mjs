import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

export default defineConfig([
  ...next,
  ...typescript,
  { settings: { next: { rootDir: "apps/web/" } } },
  globalIgnores(["**/.next/**", "**/out/**", "**/next-env.d.ts", "**/.wrangler/**", "**/public/pdfjs/**", "tmp/**", "test-results/**", "playwright-report/**"]),
]);
