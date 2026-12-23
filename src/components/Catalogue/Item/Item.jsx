import styles from "./Item.module.css";
import defImg from "./../../../img/default.png";

import { useDispatch, useSelector } from "react-redux";
import { addToCart as addToCartAPI, removeOneFromCart as removeOneFromCartAPI } from "../../../APIHandlers/CartAPI";
import { setCart, clearItem, setFavs } from "../../../store/ProfileSlice";
import { addToFavs as addToFavsAPI, removeFromFavs as removeFromFavsAPI } from "../../../APIHandlers/FavsAPI";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Link, useNavigate } from "react-router-dom";
import { faEdit, faHeart as faHeartRegular } from "@fortawesome/free-regular-svg-icons";
import {
  faHeart as faHeartSolid,
  faMinus,
  faPlus,
  faTrash,
} from "@fortawesome/free-solid-svg-icons";
import { setCatalogue } from "../../../store/CatalogueSlice";
import { deleteFromCatalogue as deleteFromCatalogueAPI } from "../../../APIHandlers/CatalogueAPI";

export default function Item(props) {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const profile = useSelector((state) => state.profile);
  const favs = profile.favs;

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

  const deleteItemFromCatalogue = async function (itemID) {
    const resultCatalogue = await deleteFromCatalogueAPI(itemID, navigate);
    if (resultCatalogue !== null) {
      dispatch(setCatalogue(resultCatalogue));
    }
  };

  const toggleFav = () => {
    if (favs.includes(props.item._id)) {
      removeFromFavs(props.item._id);
    } else {
      addToFavs(props.item._id);
    }
  };

  const isFav = favs.includes(props.item._id);
  const isModer = profile.role === "moder";

  return (
    <article className={styles.item}>
      <Link className={styles.imageLink} to={`/ItemCard/${props.item._id}`}>
        <img src={props.item.img ?? defImg} alt={props.item.title} />
      </Link>

      <div className={styles.info}>
        <div>
          {props.item.categories?.length > 0 && (
            <span className={styles.category}>{props.item.categories[0]}</span>
          )}
          <Link className={styles.link} to={`/ItemCard/${props.item._id}`}>
            {props.item.title}
          </Link>
          <p className={styles.specs}>{props.item.config || "Стандартная комплектация"}</p>
        </div>

        <div className={styles.bottom}>
          <p className={styles.price}>
            {props.item.price.toLocaleString("ru-RU")} <span>₽</span>
          </p>

          <div className={styles.actions}>
            {isModer ? (
              <>
                <button
                  type="button"
                  className={`${styles.iconButton} ${styles.edit}`}
                  onClick={() => props.setActiveItem(props.item._id)}
                  aria-label={`Редактировать «${props.item.title}»`}
                  title="Редактировать"
                >
                  <FontAwesomeIcon icon={faEdit} />
                </button>
                <button
                  type="button"
                  className={`${styles.iconButton} ${styles.deleteButton}`}
                  onClick={() => deleteItemFromCatalogue(props.item._id)}
                  aria-label={`Удалить «${props.item.title}» из каталога`}
                  title="Удалить из каталога"
                >
                  <FontAwesomeIcon icon={faTrash} />
                </button>
              </>
            ) : (
              <>
                <div className={styles.quantity}>
                  <button
                    type="button"
                    className={styles.stepButton}
                    onClick={() => removeOneFromCart(props.item._id)}
                    aria-label="Уменьшить количество"
                  >
                    <FontAwesomeIcon icon={faMinus} />
                  </button>
                  <span>{props.quantity}</span>
                  <button
                    type="button"
                    className={styles.stepButton}
                    onClick={() => addToCart(props.item._id)}
                    aria-label="Увеличить количество"
                  >
                    <FontAwesomeIcon icon={faPlus} />
                  </button>
                </div>
                <button
                  type="button"
                  className={isFav ? `${styles.iconButton} ${styles.favActive}` : styles.iconButton}
                  onClick={toggleFav}
                  aria-label={isFav ? "Убрать из избранного" : "Добавить в избранное"}
                  aria-pressed={isFav}
                  title="Избранное"
                >
                  <FontAwesomeIcon icon={isFav ? faHeartSolid : faHeartRegular} />
                </button>
                <button
                  type="button"
                  className={`${styles.iconButton} ${styles.deleteButton}`}
                  onClick={() => dispatch(clearItem(props.item))}
                  aria-label={`Удалить «${props.item.title}» из корзины`}
                  title="Удалить из корзины"
                >
                  <FontAwesomeIcon icon={faTrash} />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
