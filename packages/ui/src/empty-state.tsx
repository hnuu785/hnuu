import type { ReactNode } from "react";
import styles from "./empty-state.module.css";

type EmptyStateProps = {
  title: string;
  message: string;
  action?: ReactNode;
};

export function EmptyState({ title, message, action }: EmptyStateProps) {
  return (
    <section className={styles.emptyState}>
      <h1>{title}</h1>
      <p>{message}</p>
      {action}
    </section>
  );
}
