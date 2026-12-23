import styles from "./ItemCard.module.css";

import defImg from "./../../img/default.png";
import { useState, useEffect } from "react";
import { setCart, setFavs } from "../../store/ProfileSlice";
import { addToCart as addToCartAPI, removeOneFromCart as removeOneFromCartAPI } from "./../../APIHandlers/CartAPI";
import { addToFavs as addToFavsAPI, removeFromFavs as removeFromFavsAPI } from "./../../APIHandlers/FavsAPI";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useSelector, useDispatch } from "react-redux";
import { useParams, Link, useNavigate } from "react-router-dom";
import { addReview, getItem as getItemAPI, getSimilar as getSimilarAPI } from "../../APIHandlers/CatalogueAPI";
import Review from "./Review/Review";
import Item from "../MainPage/Catalogue/Item/Item";
import { faHeart as faHeartRegular } from "@fortawesome/free-regular-svg-icons";
import {
  faArrowLeft,
  faChevronDown,
  faHeart as faHeartSolid,
  faMinus,
  faPlus,
  faStar,
} from "@fortawesome/free-solid-svg-icons";

export default function ItemCard() {
  const params = useParams();
  const navigate = useNavigate();
  const cart = useSelector((state) => state.profile.cart);
  const favs = useSelector((state) => state.profile.favs);

  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [similarItems, setSimilarItems] = useState([]);

  const [newReviewText, setNewReviewText] = useState("");
  const [newReviewRating, setNewReviewRating] = useState(0);
  const user = useSelector((state) => state.profile.role);
  const [isDescOpen, setIsDescOpen] = useState(false);

  const dispatch = useDispatch();

  useEffect(() => {
    let active = true;
    setLoading(true);
    async function loadItem() {
      const newItem = await getItemAPI(params.ItemID);
      if (!active) {
        return;
      }
      setItem(newItem);
      setLoading(false);
    }
    loadItem();
    return () => {
      active = false;
    };
  }, [params.ItemID]);

  useEffect(() => {
    let active = true;
    setSimilarItems([]);
    async function getSimilarItems() {
      const result = await getSimilarAPI(params.ItemID, 4);
      if (!active) {
        return;
      }
      setSimilarItems(Array.isArray(result)
        ? result.filter((good) => String(good._id) !== String(params.ItemID))
        : []);
    }
    if (params.ItemID) {
      getSimilarItems();
    }
    return () => {
      active = false;
    };
  }, [params.ItemID]);

  const quantity = cart.find((cartItem) => cartItem._id === item?._id)?.num ?? 0;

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
    if (!item) {
      return;
    }
    if (favs.includes(item._id)) {
      removeFromFavs(item._id);
    } else {
      addToFavs(item._id);
    }
  };

  const submitReview = async () => {
    if (!user) {
      navigate("/auth");
      return;
    }

    await addReview(params.ItemID, newReviewText, newReviewRating, navigate);
    const updatedItem = await getItemAPI(params.ItemID);
    setItem(updatedItem);
    setNewReviewText("");
    setNewReviewRating(0);
  };

  if (loading) {
    return <div className={styles.pageState}>Загружаем товар...</div>;
  }

  if (!item) {
    return (
      <div className={styles.pageState}>
        <p>Товар не найден.</p>
        <Link className={styles.backLink} to="/catalogue">
          <FontAwesomeIcon icon={faArrowLeft} />
          Вернуться в каталог
        </Link>
      </div>
    );
  }

  const isFav = favs.includes(item._id);

  return (
    <>
      <div className={styles.breadcrumb}>
        <Link to="/catalogue">Каталог</Link>
        <span>/</span>
        <span>{item.title}</span>
      </div>

      <section className={styles.container}>
        <div className={styles.gallery}>
          <img className={styles.img} src={item.img ?? defImg} alt={item.title} />
        </div>

        <div className={styles.data}>
          {item.categories?.length > 0 && (
            <div className={styles.categories}>
              {item.categories.map((category, index) => (
                <span key={`${category}-${index}`} className={styles.category}>
                  {category}
                </span>
              ))}
            </div>
          )}

          <h1 className={styles.itemTitle}>{item.title}</h1>

          <div className={styles.priceRow}>
            <p className={styles.price}>
              {item.price !== null && item.price !== undefined ? item.price.toLocaleString("ru-RU") : "—"} <span>₽</span>
            </p>
            <button
              type="button"
              className={isFav ? `${styles.fav} ${styles.favActive}` : styles.fav}
              onClick={toggleFav}
              aria-label={isFav ? "Убрать из избранного" : "Добавить в избранное"}
              aria-pressed={isFav}
            >
              <FontAwesomeIcon icon={isFav ? faHeartSolid : faHeartRegular} />
            </button>
          </div>

          <div className={styles.configBlock}>
            <span className={styles.configTitle}>Конфигурация</span>
            <span className={styles.config}>{item.config || "Стандартная"}</span>
          </div>

          <div className={styles.purchase}>
            <div className={styles.cartActions}>
              <button
                type="button"
                className={styles.action}
                onClick={() => removeOneFromCart(item._id)}
                aria-label="Уменьшить количество"
              >
                <FontAwesomeIcon icon={faMinus} />
              </button>
              <span className={styles.quantity} aria-label={`В корзине: ${quantity}`}>
                {quantity}
              </span>
              <button
                type="button"
                className={styles.action}
                onClick={() => addToCart(item._id)}
                aria-label="Увеличить количество"
              >
                <FontAwesomeIcon icon={faPlus} />
              </button>
            </div>
            <Link className={styles.cartLink} to="/cart">
              В корзине {quantity} шт.
              <span>Перейти</span>
            </Link>
          </div>

          <div className={styles.desc}>
            <button
              type="button"
              className={styles.descToggle}
              onClick={() => setIsDescOpen(!isDescOpen)}
              aria-expanded={isDescOpen}
            >
              <span className={styles.descTitle}>Описание</span>
              <FontAwesomeIcon
                icon={faChevronDown}
                className={isDescOpen ? `${styles.arrow} ${styles.arrowUp}` : styles.arrow}
              />
            </button>
            <div className={isDescOpen ? styles.description : styles.descriptionClosed}>
              {item.desc || "Описание пока не добавлено."}
            </div>
          </div>
        </div>
      </section>

      <section className={styles.reviews} aria-labelledby="reviews-title">
        <div className={styles.reviewForm}>
          <div>
            <p className={styles.eyebrow}>Ваше мнение</p>
            <h2 className={styles.sectionTitle}>Оставить отзыв</h2>
          </div>

          {user ? (
            <>
              <div className={styles.ratingStars} aria-label="Выберите оценку">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    className={styles.starButton}
                    onClick={() => setNewReviewRating(star)}
                    aria-label={`Оценка ${star} из 5`}
                    aria-pressed={star <= newReviewRating}
                  >
                    <FontAwesomeIcon
                      icon={faStar}
                      className={star <= newReviewRating ? styles.starActive : styles.star}
                    />
                  </button>
                ))}
              </div>
              <textarea
                value={newReviewText}
                onChange={(e) => setNewReviewText(e.target.value)}
                placeholder="Поделитесь впечатлениями о товаре..."
                className={styles.reviewTextarea}
                aria-label="Текст отзыва"
              />
              <button
                type="button"
                onClick={submitReview}
                disabled={newReviewText.length < 5 || newReviewRating === 0}
                className={styles.submitReviewButton}
              >
                Отправить отзыв
              </button>
            </>
          ) : (
            <div className={styles.loginPrompt}>
              <p>Войдите в аккаунт, чтобы оценить товар и оставить отзыв.</p>
              <Link className={styles.loginLink} to="/auth">Войти</Link>
            </div>
          )}
        </div>

        <div className={styles.reviewsHeader}>
          <h2 className={styles.sectionTitle} id="reviews-title">
            Отзывы
            {item.reviews?.length > 0 && (
              <span className={styles.reviewsCount}>{item.reviews.length}</span>
            )}
          </h2>
        </div>

        <div className={styles.reviewList}>
          {item.reviews && item.reviews.length ? (
            item.reviews.map((review, index) => (
              <Review key={index} review={review} />
            ))
          ) : (
            <p className={styles.emptyReviews}>Пока отзывов никто не оставил. Будьте первым!</p>
          )}
        </div>
      </section>

      {similarItems.length > 0 && (
        <section className={styles.similar} aria-labelledby="similar-title">
          <p className={styles.eyebrow}>Вам может понравиться</p>
          <h2 className={styles.sectionTitle} id="similar-title">Похожие товары</h2>
          <div className={styles.similarItems}>
            {similarItems.map((good) => <Item key={good._id} good={good} />)}
          </div>
        </section>
      )}
    </>
  );
}
