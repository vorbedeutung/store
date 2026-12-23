import styles from "./ItemCard.module.css";

import defImg from "./../../img/default.png";
import { useState, useEffect } from "react";
import {setCart, setFavs} from "../../store/ProfileSlice";
import {addToCart as addToCartAPI, removeOneFromCart as removeOneFromCartAPI} from "./../../APIHandlers/CartAPI";
import { addToFavs as addToFavsAPI, removeFromFavs as removeFromFavsAPI } from "./../../APIHandlers/FavsAPI";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useSelector, useDispatch } from "react-redux";
import { useParams, Link, useNavigate} from "react-router-dom";
import {addReview, getItem as getItemAPI, getSimilar as getSimilarAPI} from "../../APIHandlers/CatalogueAPI";
import Review from "./Review/Review";
import Item from "../MainPage/Catalogue/Item/Item";
import { faStar } from "@fortawesome/free-solid-svg-icons";

function pressToClick(fn) {
  return (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fn();
    }
  };
}

export default function ItemCard() {
  const params = useParams();
  const navigate = useNavigate();
  const cart = useSelector(state => state.profile.cart);
  const favs = useSelector(state => state.profile.favs);

  const [item, setItem] = useState(null);
  const [similarItems, setSimilarItems] = useState([]);


  const [newReviewText, setNewReviewText] = useState("");
  const [newReviewRating, setNewReviewRating] = useState(0);
  const user = useSelector(state => state.profile.role);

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

  useEffect(() => {
    async function getItem() {
      const newItem = await getItemAPI(params.ItemID);
      setItem(newItem);
    }
    getItem();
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
        ? result.filter(good => String(good._id) !== String(params.ItemID))
        : []);
    }
    if (params.ItemID) {
      getSimilarItems();
    }
    return () => {
      active = false;
    };
  }, [params.ItemID]);
  const quantity = cart.find(cartItem => cartItem._id === item?._id)?.num ?? 0;

  const [isDescOpen, setIsDescOpen] = useState(false);

  const dispatch = useDispatch();

  const addToCart = async function(itemId) {
    const resultCart = await addToCartAPI(itemId, navigate);
    if (resultCart !== null) {
      dispatch(setCart({cart:resultCart}));
    }
  };

  const removeOneFromCart = async function(itemId) {
    const resultCart = await removeOneFromCartAPI(itemId, navigate);
    if (resultCart !== null) {
      dispatch(setCart({cart:resultCart}));
    }
  };

  const addToFavs = async function(itemId) {
    const resultFavs = await addToFavsAPI(itemId, navigate);
    if (resultFavs !== null) {
      dispatch(setFavs(resultFavs));
    }
  };

  const removeFromFavs = async function(itemId) {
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

  return (
    <>
      <div className={styles.container}>
        <img className={styles.img} src={item?.img ?? defImg} alt={item?.title ?? ""} />
        <div className={styles.data}>
          <p className={styles.itemTitle}>{item?.title}</p>
          {item?.categories?.length > 0 && (
            <div className={styles.categories}>
              <span className={styles.categoriesTitle}>Категории:</span>
              <ul className={styles.categoryList}>
                {item.categories.map((category, index) => (
                  <li key={`${category}-${index}`} className={styles.category}>
                    {category}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className={styles.price}>{item?.price?.toLocaleString()+" руб."}</p>
          <p className={styles.configTitle}>Конфигурация</p>
          <div className={styles.config}>{item?.config}</div>
          <div className={styles.cartInfo} />
          <div className={styles.actions}>
            <div className={styles.cartActions}>
              <button className={styles.action} onClick={() => item && removeOneFromCart(item._id)}>-</button>
                        
              <button className={styles.cart}><Link to="/cart">В корзине {quantity} шт <br />Перейти</Link></button>
                        
              <button className={styles.action} onClick={() => item && addToCart(item._id)}>+</button>
            </div>
            <div className={styles.fav} role="button" tabIndex={0} onClick={toggleFav} onKeyDown={pressToClick(toggleFav)}>
              <svg className={favs.includes(item?._id ?? "") ? [styles.heartActive, styles.heart].join(" ") : styles.heart} viewBox="0 0 300 300">
                <rect width="100%" height="100%" />
                <g >
                  <path d="m148.39 77.188c57.59-165.22 283.23 0 0 212.42-283.23-212.42-57.59-377.64 0-212.42z" />
                </g>
              </svg>
            </div>
          </div>
          <div className={styles.desc} role="button" tabIndex={0} onClick={() => { setIsDescOpen(!isDescOpen); }} onKeyDown={pressToClick(() => setIsDescOpen(!isDescOpen))}>
            <div className={styles.descHeader}>
              <div className={styles.descTitle}>Описание</div>
              <div className={isDescOpen ? styles.arrowUp:styles.arrow}><FontAwesomeIcon icon="fas fa-chevron-down" /></div>
            </div>
            <div className={isDescOpen ? styles.description : styles.descriptionClosed}>{item?.desc}</div>
          </div>
        </div>
      </div>
            
      <div className={styles.reviews}>
        <div className={styles.reviewForm}>
          <h3>Оставить отзыв</h3>
          {user ? (
            <>
              <div className={styles.ratingStars}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <FontAwesomeIcon
                    key={star}
                    icon={faStar}
                    className={star <= newReviewRating ? styles.starActive : styles.star}
                    role="button"
                    tabIndex={0}
                    onClick={() => setNewReviewRating(star)}
                    onKeyDown={pressToClick(() => setNewReviewRating(star))}
                  />
                ))}
              </div>
              <textarea
                value={newReviewText}
                onChange={(e) => setNewReviewText(e.target.value)}
                placeholder="Ваш отзыв..."
                className={styles.reviewTextarea}
              />
              <button 
                onClick={submitReview}
                disabled={newReviewText.length < 5 || newReviewRating === 0}
                className={styles.submitReviewButton}
              >
        Отправить отзыв
              </button>
            </>
          ) : (
            <p>Войдите, чтобы оставить отзыв</p>
          )}
        </div>

        <div className={styles.reviewsTitle}>
                    Отзывы:
        </div>
        <div>
          {item?.reviews && item.reviews.length?
            item.reviews.map((review, index) => {
              return <Review key={index} review={review}/>;
            })
            :"Пока отзывов никто не оставил"
          }
        </div>
      </div>
      {similarItems.length > 0 && (
        <div className={styles.similar}>
          <div className={styles.similarTitle}>Похожие товары</div>
          <div className={styles.similarItems}>
            {similarItems.map(good => <Item key={good._id} good={good} />)}
          </div>
        </div>
      )}
    </>
  );
}
