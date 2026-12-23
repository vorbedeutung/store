import styles from "./Item.module.css";
import defImg from "./../../../img/default.png";

import { useDispatch, useSelector } from "react-redux";
import {
  addToCart as addToCartAPI,
  removeOneFromCart as removeOneFromCartAPI,
} from "../../../APIHandlers/CartAPI";
import { setCart, clearItem, setFavs } from "../../../store/ProfileSlice";
import {
  addToFavs as addToFavsAPI,
  removeFromFavs as removeFromFavsAPI,
} from "../../../APIHandlers/FavsAPI";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faHeart as faHeartRegular } from "@fortawesome/free-regular-svg-icons";
import { faHeart as faHeartSolid, faMinus, faPlus, faTrash } from "@fortawesome/free-solid-svg-icons";
import { Link, useNavigate } from "react-router-dom";

export default function Item(props) {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const favs = useSelector((state) => state.profile.favs);

  const addToCart = async function (itemId) {
    const resultCart = await addToCartAPI(itemId, navigate);
    if (resultCart !== null) {
      dispatch(setCart({ cart: resultCart }));
    }
  };

  const removeOneFromCart = async function (itemId) {
    const resultCart = await removeOneFromCartAPI(itemId, navigate);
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
    if (favs.includes(props.good._id)) {
      removeFromFavs(props.good._id);
    } else {
      addToFavs(props.good._id);
    }
  };

  const isFav = favs.includes(props.good._id);

  return (
    <article className={styles.item}>
      <Link className={styles.imageLink} to={`/ItemCard/${props.good._id}`}>
        <img src={props.good.img ?? defImg} alt={props.good.title} />
      </Link>

      <div className={styles.info}>
        <div className={styles.heading}>
          <div>
            <Link className={styles.link} to={`/ItemCard/${props.good._id}`}>
              {props.good.title}
            </Link>
            <p className={styles.specs}>{props.good.config || "Стандартная комплектация"}</p>
          </div>
          <button
            type="button"
            className={isFav ? `${styles.iconButton} ${styles.favActive}` : styles.iconButton}
            onClick={toggleFav}
            aria-label={isFav ? "Убрать из избранного" : "Добавить в избранное"}
            aria-pressed={isFav}
          >
            <FontAwesomeIcon icon={isFav ? faHeartSolid : faHeartRegular} />
          </button>
        </div>

        <div className={styles.bottom}>
          <div className={styles.unitPrice}>
            {props.good.price.toLocaleString("ru-RU")} <span>₽ / шт</span>
          </div>

          <div className={styles.controls}>
            <div className={styles.quantity}>
              <button
                type="button"
                className={styles.plus}
                onClick={() => removeOneFromCart(props.good._id)}
                aria-label="Уменьшить количество"
              >
                <FontAwesomeIcon icon={faMinus} />
              </button>
              <span>{props.quantity}</span>
              <button
                type="button"
                className={styles.plus}
                onClick={() => addToCart(props.good._id)}
                aria-label="Увеличить количество"
              >
                <FontAwesomeIcon icon={faPlus} />
              </button>
            </div>

            <div className={styles.totalPrice}>
              {(props.good.price * props.quantity).toLocaleString("ru-RU")} <span>₽</span>
            </div>

            <button
              type="button"
              className={`${styles.iconButton} ${styles.removeButton}`}
              onClick={() => dispatch(clearItem(props.good))}
              aria-label={`Удалить «${props.good.title}» из корзины`}
              title="Удалить из корзины"
            >
              <FontAwesomeIcon icon={faTrash} />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
