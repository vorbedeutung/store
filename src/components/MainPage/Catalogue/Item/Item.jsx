import { useSelector, useDispatch } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import { setCart, setFavs } from "../../../../store/ProfileSlice";
import { addToCart as addToCartAPI } from "../../../../APIHandlers/CartAPI";
import { addToFavs as addToFavsAPI, removeFromFavs as removeFromFavsAPI } from "../../../../APIHandlers/FavsAPI";

import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faHeart as faHeartRegular } from "@fortawesome/free-regular-svg-icons";
import { faCartPlus, faHeart as faHeartSolid } from "@fortawesome/free-solid-svg-icons";

import styles from "./Item.module.css";
import defImg from "./../../../../img/default.png";

export default function Item({ good }) {
  const items = useSelector((state) => state.profile.cart);
  const favs = useSelector((state) => state.profile.favs);
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const addToCart = async function (itemId) {
    const resultCart = await addToCartAPI(itemId, navigate);
    if (resultCart !== null) {
      dispatch(setCart({ cart: resultCart }));
    }
  };
  const addToFavs = async function (itemId) {
    const resultFavs = await addToFavsAPI(itemId, navigate);
    if (resultFavs !== null) {
      dispatch(setFavs(resultFavs));
    }
  };
  const removeFromFavs = async function (itemId) {
    const resultFavs = await removeFromFavsAPI(itemId, navigate);
    if (resultFavs !== null) {
      dispatch(setFavs(resultFavs));
    }
  };

  const toggleFav = () => {
    if (favs.includes(good._id)) {
      removeFromFavs(good._id);
    } else {
      addToFavs(good._id);
    }
  };

  const quantity = items.find((item) => item._id === good._id)?.num ?? 0;
  const isFav = favs.includes(good._id);

  return (
    <article className={styles.item}>
      <Link className={styles.imageLink} to={`/ItemCard/${good._id}`} aria-label={good.title}>
        <img alt={good.title} src={good.img ?? defImg} className={styles.img} />
      </Link>

      <button
        type="button"
        className={isFav ? `${styles.heart} ${styles.heartActive}` : styles.heart}
        onClick={toggleFav}
        aria-label={isFav ? "Убрать из избранного" : "Добавить в избранное"}
        aria-pressed={isFav}
      >
        <FontAwesomeIcon icon={isFav ? faHeartSolid : faHeartRegular} />
      </button>

      <div className={styles.body}>
        <Link className={styles.link} to={`/ItemCard/${good._id}`}>
          {good.title}
        </Link>
        <div className={styles.buyBlock}>
          <div className={styles.price}>
            {good.price.toLocaleString("ru-RU")} <span>₽</span>
          </div>
          <button
            type="button"
            className={styles.cart}
            onClick={() => addToCart(good._id)}
            aria-label={`Добавить «${good.title}» в корзину`}
            title="Добавить в корзину"
          >
            <FontAwesomeIcon icon={faCartPlus} />
            {quantity > 0 && <span className={styles.quantity}>{quantity}</span>}
          </button>
        </div>
      </div>
    </article>
  );
}
