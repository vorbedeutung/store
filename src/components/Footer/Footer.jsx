import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faClock, faLocationDot, faPhone } from "@fortawesome/free-solid-svg-icons";
import { Link } from "react-router-dom";

import styles from "./Footer.module.css";

export default function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.brandColumn}>
          <Link to="/" className={styles.logo}>Store</Link>
          <p className={styles.tagline}>
            Компьютерные комплектующие, периферия и готовые решения для работы и творчества.
          </p>
        </div>

        <div className={styles.column}>
          <p className={styles.columnTitle}>Навигация</p>
          <Link className={styles.link} to="/catalogue">Каталог</Link>
          <Link className={styles.link} to="/orders">Заказы</Link>
          <Link className={styles.link} to="/cart">Корзина</Link>
        </div>

        <div className={styles.column}>
          <p className={styles.columnTitle}>Контакты</p>
          <p className={styles.contact}>
            <FontAwesomeIcon icon={faPhone} />
            +7 800 222 33 44
          </p>
          <p className={styles.contact}>
            <FontAwesomeIcon icon={faLocationDot} />
            г. Рязань, ул. Гагарина, 59/1
          </p>
          <p className={styles.contact}>
            <FontAwesomeIcon icon={faClock} />
            Ежедневно, 10:00–20:00
          </p>
        </div>
      </div>
      <div className={styles.bottom}>
        <span>© {new Date().getFullYear()} Store</span>
        <span>Собрано с вниманием к деталям</span>
      </div>
    </footer>
  );
}
