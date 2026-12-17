import type { ReactNode } from "react";
import styles from "./navigation.module.css";

type NavigationProps = {
  label: string;
  children: ReactNode;
};

export function Navigation({ label, children }: NavigationProps) {
  return (
    <nav className={styles.navigation} aria-label={label}>
      {children}
    </nav>
  );
}
