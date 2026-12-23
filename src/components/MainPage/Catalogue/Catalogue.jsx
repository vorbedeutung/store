import styles from "./Catalogue.module.css";
import Item from "./Item/Item";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRight } from "@fortawesome/free-solid-svg-icons";
import { useState, useEffect } from "react";
import {
  getPopular as getPopularAPI,
  getRecommendations as getRecommendationsAPI,
} from "./../../../APIHandlers/CatalogueAPI";
import { Link } from "react-router-dom";

export default function Catalogue() {
  const [catMode, setCatMode] = useState("promo");
  const [goods, setGoods] = useState([]);
  const [status, setStatus] = useState("loading");

  useEffect(() => {
    let active = true;
    async function loadGoods() {
      setStatus("loading");
      setGoods([]);
      const catalogue = catMode === "popular"
        ? await getPopularAPI(8)
        : await getRecommendationsAPI(8);
      if (!active) {
        return;
      }
      if (!Array.isArray(catalogue)) {
        setGoods([]);
        setStatus("error");
        return;
      }
      setGoods(catalogue);
      setStatus("ready");
    }
    loadGoods();
    return () => {
      active = false;
    };
  }, [catMode]);

  return (
    <section className={styles.container} id="pick" aria-labelledby="picks-title">
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Подборки</p>
          <h2 className={styles.title} id="picks-title">
            {catMode === "popular" ? "Популярное сейчас" : "Рекомендуем для вас"}
          </h2>
        </div>
        <div className={styles.nav} role="tablist" aria-label="Подборки товаров">
          <button
            type="button"
            role="tab"
            aria-selected={catMode === "promo"}
            onClick={() => setCatMode("promo")}
            className={catMode === "promo" ? `${styles.link} ${styles.activeLink}` : styles.link}
          >
            Для вас
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={catMode === "popular"}
            onClick={() => setCatMode("popular")}
            className={catMode === "popular" ? `${styles.link} ${styles.activeLink}` : styles.link}
          >
            Популярное
          </button>
        </div>
      </div>

      {status === "loading" && (
        <div className={styles.status}>Загружаем товары...</div>
      )}
      {status === "error" && (
        <div className={styles.status}>Не удалось загрузить товары</div>
      )}
      {status === "ready" && goods.length === 0 && (
        <div className={styles.status}>Товаров пока нет</div>
      )}
      {status === "ready" && goods.length > 0 && (
        <div className={styles.itemsWrapper}>
          {goods.map((good) => <Item key={good._id} good={good} />)}
        </div>
      )}

      <div className={styles.linkContainer}>
        <Link to="/catalogue" className={styles.moreLink}>
          Смотреть весь каталог
          <FontAwesomeIcon icon={faArrowRight} />
        </Link>
      </div>
    </section>
  );
}
