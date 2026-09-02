import styles from "./About.module.css";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faStore } from "@fortawesome/fontawesome-free-solid";
import { Link } from "react-router-dom";

export default function About() {
  return (
    <div className={styles.container}>
      <p className={styles.icon}><FontAwesomeIcon icon={faStore} /></p>
      <p className={styles.title}>О магазине</p>
      <p className={styles.description}>Описание. Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut</p>
      <p><Link className={styles.link} to="/catalogue">Подробнее</Link></p>
    </div>
  );
}