import { useSelector } from "react-redux";
import Item from "./Item/Item";
import styles from "./Order.module.css";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCalendarDays, faUser } from "@fortawesome/free-solid-svg-icons";

function getStatusTag(status) {
  const text = getStatusText(+status);
  let statusClass = styles.pending;

  switch (+status) {
    case 0:
      statusClass = styles.pending;
      break;
    case 1:
      statusClass = styles.delivering;
      break;
    case 2:
      statusClass = styles.completed;
      break;
    case 3:
      statusClass = styles.cancelled;
      break;
    default:
      statusClass = styles.pending;
      break;
  }

  return <span className={`${styles.status} ${statusClass}`}>{text}</span>;
}

function getStatusText(status) {
  switch (status) {
    case 0:
      return "На рассмотрении";
    case 1:
      return "Доставляется";
    case 2:
      return "Вручён";
    case 3:
      return "Отменён";
    default:
      return "Неизвестен";
  }
}

export default function Order(props) {
  const role = useSelector((state) => state.profile.role);
  const total = props.order.cart.reduce(
    (sum, entry) => sum + (entry.item?.price ?? 0) * entry.num,
    0
  );

  return (
    <article className={styles.container}>
      <div className={styles.title}>
        <div className={styles.customer}>
          <span className={styles.avatar}>
            <FontAwesomeIcon icon={faUser} />
          </span>
          <div>
            <div className={styles.customerName}>{props.order.user?.name}</div>
            <div className={styles.date}>
              <FontAwesomeIcon icon={faCalendarDays} />
              {props.order.date}
            </div>
          </div>
        </div>

        <div className={styles.statusBlock}>
          <span className={styles.statusLabel}>Статус</span>
          {role !== "admin" ? (
            getStatusTag(props.order.status)
          ) : (
            <select
              className={styles.select}
              aria-label="Статус заказа"
              value={String(props.order.status ?? "0")}
              onChange={(e) => props.changeStatus(props.order._id, e.target.value, e)}
            >
              <option value="0">На рассмотрении</option>
              <option value="1">Доставляется</option>
              <option value="2">Вручён</option>
              <option value="3">Отменён</option>
            </select>
          )}
        </div>
      </div>

      <div className={styles.cart}>
        {props.order.cart.map((item) => (
          <Item key={item._id} item={item.item} quantity={item.num} />
        ))}
      </div>

      <div className={styles.footer}>
        <span>Сумма заказа</span>
        <strong>{total.toLocaleString("ru-RU")} ₽</strong>
      </div>
    </article>
  );
}
