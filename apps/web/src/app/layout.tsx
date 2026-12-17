import type { Metadata } from "next";
import type { ReactNode } from "react";
import Image from "next/image";
import { SiteHeader } from "@/components/site-header";
import { profile } from "@/content/site";
import "@fontsource-variable/nunito";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: profile.name, template: `%s | ${profile.name}` },
  description: `${profile.greeting} ${profile.introduction}`,
  icons: { icon: "/cat.svg" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <picture className="landscape">
          <source media="(max-aspect-ratio: 1/1)" srcSet="/images/meadow-portrait.webp" />
          <Image src="/images/meadow.webp" alt="" fill loading="eager" fetchPriority="high" />
        </picture>
        <SiteHeader />
        <main>{children}</main>
      </body>
    </html>
  );
}
