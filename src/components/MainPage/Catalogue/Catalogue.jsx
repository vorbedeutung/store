import styles from "./Catalogue.module.css";
import Item from "./Item/Item";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRight } from "@fortawesome/fontawesome-free-solid";
import { useState, useEffect } from "react";
import {
  getPopular as getPopularAPI,
  getRecommendations as getRecommendationsAPI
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
    <div className={styles.container}>
      <div className={styles.nav}> 
        <button type="button" onClick={() => setCatMode("promo")} className={catMode === "promo" ? [styles.activeLink, styles.link].join(" ") : styles.link}>Для вас</button>
        <button type="button" onClick={() => setCatMode("popular")} className={catMode === "popular" ? [styles.activeLink, styles.link].join(" ") : styles.link}>Популярное</button>
      </div>
      {status === "loading" && (
        <p className={styles.status}>Загружаем товары...</p>
      )}
      {status === "error" && (
        <p className={styles.status}>Не удалось загрузить товары</p>
      )}
      {status === "ready" && goods.length === 0 && (
        <p className={styles.status}>Товаров пока нет</p>
      )}
      {status === "ready" && goods.length > 0 && (
        <div className={styles.itemsWrapper}>
          {goods.map(good => <Item key={good._id} good={good} />)}
        </div>
      )}
      <div className={styles.linkContainer}><Link to="/catalogue" className={styles.link}>Смотреть все <FontAwesomeIcon icon={faArrowRight} /></Link></div>
    </div>
  );
}
