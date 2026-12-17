import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function config(phase: string): NextConfig {
  const common = {
    trailingSlash: true,
    devIndicators: false as const,
    images: { unoptimized: true },
  };

  if (phase !== PHASE_DEVELOPMENT_SERVER) return { ...common, output: "export" };
  return {
    ...common,
    skipTrailingSlashRedirect: true,
    experimental: { proxyClientMaxBodySize: "34mb" },
    async rewrites() {
      return [{ source: "/api/:path*", destination: "http://127.0.0.1:8787/api/:path*" }];
    },
  };
}
