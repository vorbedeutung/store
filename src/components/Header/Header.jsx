import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faBoxesStacked,
  faCartShopping,
  faClipboardList,
  faStore,
  faUser,
  faUsers,
} from "@fortawesome/free-solid-svg-icons";
import { useSelector } from "react-redux";
import { Link, NavLink } from "react-router-dom";

import styles from "./Header.module.css";

const navClass = ({ isActive }) =>
  isActive ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink;

export default function Header() {
  const cartItems = useSelector((state) => state.profile.cart);
  const userRole = useSelector((state) => state.profile.role);
  const cartSize = cartItems.reduce((acc, item) => acc + item.num, 0);

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link to="/" className={styles.brand} aria-label="Store — на главную">
          <span className={styles.brandMark}>
            <FontAwesomeIcon icon={faStore} />
          </span>
          <span className={styles.brandText}>
            <span className={styles.logo}>Store</span>
            <span className={styles.brandSub}>computer components</span>
          </span>
        </Link>

        <nav className={styles.nav} aria-label="Основная навигация">
          <NavLink to="/" end className={navClass}>
            Главная
          </NavLink>
          <NavLink to="/catalogue" className={navClass}>
            Каталог
          </NavLink>
          <NavLink to="/orders" className={navClass}>
            Заказы
          </NavLink>
        </nav>

        <div className={styles.actions}>
          {userRole === "admin" && (
            <Link to="/users" className={styles.action} aria-label="Пользователи" title="Пользователи">
              <FontAwesomeIcon icon={faUsers} />
            </Link>
          )}
          {userRole === "moder" && (
            <Link to="/catalogue" className={styles.action} aria-label="Управление каталогом" title="Управление каталогом">
              <FontAwesomeIcon icon={faBoxesStacked} />
            </Link>
          )}
          <Link to="/orders" className={styles.action} aria-label="Заказы" title="Заказы">
            <FontAwesomeIcon icon={faClipboardList} />
          </Link>
          <Link to="/auth" className={styles.action} aria-label="Профиль" title="Профиль">
            <FontAwesomeIcon icon={faUser} />
          </Link>
          <Link to="/cart" className={`${styles.action} ${styles.cartAction}`} aria-label={`Корзина, товаров: ${cartSize}`} title="Корзина">
            <FontAwesomeIcon icon={faCartShopping} />
            {cartSize > 0 && <span className={styles.cartSize}>{cartSize}</span>}
          </Link>
        </div>
      </div>
    </header>
  );
}
