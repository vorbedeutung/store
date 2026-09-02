import styles from "./Catalogue.module.css";
import Item from "./Item/Item";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRight } from "@fortawesome/fontawesome-free-solid";
import { useState, useEffect } from "react";
import { getRecommendations as getRecommendationsAPI } from "./../../../APIHandlers/CatalogueAPI";
import { Link } from "react-router-dom";

export default function Catalogue() {
  const [catMode, setCatMode] = useState("promo");
  const [goods, setGoods] = useState([]);
  useEffect(() => {
    async function getCatalogueUseEffect() {
      const catalogue = await getRecommendationsAPI();
      setGoods(catalogue);
    }
    getCatalogueUseEffect();
  }, []);

  return (
    <div className={styles.container}>
      <div className={styles.nav}> 
        <button type="button" onClick={() => setCatMode("promo")} className={catMode === "promo" ? [styles.activeLink, styles.link].join(" ") : styles.link}>Для вас</button>
        <button type="button" onClick={() => setCatMode("popular")} className={catMode === "popular" ? [styles.activeLink, styles.link].join(" ") : styles.link}>Популярное</button>
      </div>
      <div className={styles.itemsWrapper}>
        {goods.map(good => <Item key={good._id} good={good} />)}
      </div>
      <div className={styles.linkContainer}><Link to="/catalogue" className={styles.link}>Смотреть все <FontAwesomeIcon icon={faArrowRight} /></Link></div>
    </div>
  );
}
