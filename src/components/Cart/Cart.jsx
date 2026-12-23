import styles from "./Cart.module.css";
import { useDispatch, useSelector } from "react-redux";
import { addOrder as addOrderAPI } from "../../APIHandlers/OrdersAPI";
import {
  getCatalogue as getCatalogueAPI,
  getRecommendations as getRecommendationsAPI,
} from "../../APIHandlers/CatalogueAPI";

import Item from "./Item/Item";
import Recommends from "./Recommends/Recommends";
import { Link, useNavigate } from "react-router-dom";
import { clearCart as clearCartAPI } from "../../APIHandlers/CartAPI";
import { setCart } from "../../store/ProfileSlice";
import { setCatalogue } from "../../store/CatalogueSlice";
import { setOrders } from "../../store/OrdersSlice";
import { useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRight, faCartShopping, faCheck } from "@fortawesome/free-solid-svg-icons";

export default function Cart({ authReady = true }) {
  const cartItems = useSelector((state) => state.profile.cart);
  const catalogueItems = useSelector((state) => state.catalogue.items);
  const profileID = useSelector((state) => state.profile._id);
  const [recommendedItems, setRecommendedItems] = useState([]);

  const navigate = useNavigate();
  const dispatch = useDispatch();

  useEffect(() => {
    if (authReady && !profileID) {
      navigate("/auth");
    }
  }, [authReady, profileID, navigate]);

  useEffect(() => {
    let active = true;
    if (catalogueItems.length > 0) {
      return undefined;
    }
    async function loadCatalogue() {
      const catalogue = await getCatalogueAPI();
      if (active && Array.isArray(catalogue)) {
        dispatch(setCatalogue(catalogue));
      }
    }
    loadCatalogue();
    return () => {
      active = false;
    };
  }, [catalogueItems.length, dispatch]);

  const cartKey = cartItems.map((item) => item._id).sort().join(",");

  useEffect(() => {
    let active = true;
    if (!profileID) {
      setRecommendedItems([]);
      return undefined;
    }
    async function loadRecommendations() {
      const recommendations = await getRecommendationsAPI(8);
      if (!active) {
        return;
      }
      setRecommendedItems(Array.isArray(recommendations) ? recommendations : []);
    }
    loadRecommendations();
    return () => {
      active = false;
    };
  }, [profileID, cartKey]);

  const cartSize = cartItems.reduce((acc, item) => acc + item.num, 0);
  const cartPrice = cartItems.reduce(
    (acc, item) => acc + (catalogueItems.find((catItem) => catItem._id === item._id)?.price ?? 0) * item.num,
    0
  );

  async function checkout() {
    const orders = await addOrderAPI(cartItems, profileID, navigate);
    const cart = await clearCartAPI(navigate);

    if (cart !== null) {
      dispatch(setCart({ cart: cart }));
    }
    if (orders !== null) {
      dispatch(setOrders(orders));
    }
    navigate("/");
  }

  return (
    <>
      <div className={styles.pageHeader}>
        <div>
          <p className={styles.eyebrow}>Ваш заказ</p>
          <h1 className={styles.pageTitle}>Корзина</h1>
        </div>
        {cartItems.length > 0 && (
          <Link className={styles.continueLink} to="/catalogue">
            Продолжить покупки
            <FontAwesomeIcon icon={faArrowRight} />
          </Link>
        )}
      </div>

      <div className={styles.container}>
        <div className={styles.list}>
          {cartItems.length > 0 ? (
            cartItems.map((item) => {
              const catalogueItem = catalogueItems.find((catItem) => catItem._id === item._id);
              if (!catalogueItem) {
                return null;
              }
              return <Item key={item._id} good={catalogueItem} quantity={item.num} />;
            })
          ) : (
            <div className={styles.empty}>
              <span className={styles.emptyIcon}>
                <FontAwesomeIcon icon={faCartShopping} />
              </span>
              <h2>Корзина пока пуста</h2>
              <p>Добавьте товары из каталога — они появятся здесь.</p>
              <Link className={styles.emptyLink} to="/catalogue">
                Перейти в каталог
                <FontAwesomeIcon icon={faArrowRight} />
              </Link>
            </div>
          )}
        </div>

        {cartItems.length > 0 && (
          <aside className={styles.checkout}>
            <div className={styles.promocode}>
              <p className={styles.inputTitle}>Введите промокод</p>
              <div className={styles.inputWrapper}>
                <input className={styles.input} placeholder="Промокод" aria-label="Промокод" />
                <button type="button" className={styles.confirmPromocode} aria-label="Применить промокод">
                  <FontAwesomeIcon icon={faCheck} />
                </button>
              </div>
            </div>

            <div className={styles.result}>
              <div className={styles.goodsResult}>
                <div>Товары ({cartSize})</div>
                <div>{cartPrice.toLocaleString("ru-RU")} руб.</div>
              </div>
              <div className={styles.goodsResult}>
                <div>Итого к оплате</div>
                <div className={styles.totalPrice}>
                  {cartPrice.toLocaleString("ru-RU")} руб.
                </div>
              </div>
              <button type="button" className={styles.checkoutButton} onClick={checkout}>
                Оформить заказ
                <FontAwesomeIcon icon={faArrowRight} />
              </button>
            </div>
          </aside>
        )}
      </div>

      <Recommends items={recommendedItems} />
    </>
  );
}
