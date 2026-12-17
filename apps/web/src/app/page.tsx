import { profile } from "@/content/site";
import styles from "./page.module.css";

export default function Home() {
  return (
    <section className={styles.intro}>
      <h1 className={styles.name}>
        {profile.name}
        <svg aria-hidden="true" className={styles.stars} viewBox="0 0 440 150" fill="#fffce9">
          <path d="M26 65C29 81 31 84 44 87 31 90 29 93 26 109 23 93 21 90 8 87 21 84 23 81 26 65Z" />
          <path d="M398 15C401 31 404 36 418 39 404 42 401 47 398 63 395 47 392 42 378 39 392 36 395 31 398 15Z" />
          <path d="M424 58Q425 68 434 70 425 72 424 82 422 72 414 70 422 68 424 58Z" />
        </svg>
      </h1>
      <p>
        {profile.greeting}
        <br />
        {profile.introduction}
      </p>
    </section>
  );
}
