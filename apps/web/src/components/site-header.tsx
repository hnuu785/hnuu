"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Navigation } from "@hnuu/ui/navigation";
import { pages, profile } from "@/content/site";
import styles from "./site-header.module.css";

export function SiteHeader() {
  const pathname = usePathname();

  return (
    <header className={styles.header}>
      <Link className={styles.logo} href={pages.home.href} aria-label={profile.name}>
        <Image src="/cat.svg" alt="" width={42} height={38} />
        <span>{profile.name}</span>
      </Link>
      <Navigation label="주 메뉴">
        {Object.values(pages).map(({ title, href }) => (
          <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
            {title}
          </Link>
        ))}
      </Navigation>
    </header>
  );
}
