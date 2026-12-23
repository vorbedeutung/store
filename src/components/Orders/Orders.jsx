import { useDispatch, useSelector } from "react-redux";
import {
  getOrdersAll as getOrdersAllAPI,
  getMyOrders as getMyOrdersAPI,
  setOrderStatus as setOrderStatusAPI,
} from "../../APIHandlers/OrdersAPI";
import styles from "./Orders.module.css";

import Order from "./Order/Order";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

import { setOrders } from "../../store/OrdersSlice";
import ReportButton from "../ReportButton/ReportButton";

export default function Orders() {
  const orders = useSelector((state) => state.orders.items);
  const userRole = useSelector((state) => state.profile.role);
  const navigate = useNavigate();
  const dispatch = useDispatch();

  useEffect(() => {
    async function getSetOrders() {
      const loadedOrders = userRole === "admin"
        ? await getOrdersAllAPI(navigate)
        : await getMyOrdersAPI(navigate);
      if (loadedOrders !== null) {
        dispatch(setOrders(loadedOrders));
      }
    }
    getSetOrders();
  }, [userRole, dispatch, navigate]);

  async function changeStatus(orderID, status) {
    const updatedOrders = await setOrderStatusAPI(orderID, status, navigate);
    if (updatedOrders !== null) {
      dispatch(setOrders(updatedOrders));
    }
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>{userRole === "admin" ? "Администрирование" : "История покупок"}</p>
          <h1 className={styles.title}>Заказы</h1>
          <p className={styles.subtitle}>Всего заказов: <strong>{orders.length}</strong></p>
        </div>
        {userRole === "admin" && <ReportButton />}
      </div>

      {orders.length === 0 ? (
        <div className={styles.empty}>Заказов пока нет.</div>
      ) : (
        <div className={styles.list}>
          {orders.map((item) => (
            <Order key={item._id} order={item} changeStatus={changeStatus} />
          ))}
        </div>
      )}
    </div>
  );
}
