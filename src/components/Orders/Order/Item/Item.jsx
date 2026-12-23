import styles from "./Item.module.css";
import defImg from "../../../../img/default.png";
import { Link } from "react-router-dom";

export default function Item(props) {
  return (
    <div className={styles.item}>
      <div className={styles.description}>
        <Link className={styles.imageLink} to={`/ItemCard/${props.item._id}`}>
          <img src={props.item.img ?? defImg} alt={props.item.title} />
        </Link>
        <div className={styles.text}>
          <Link className={styles.link} to={`/ItemCard/${props.item._id}`}>
            {props.item.title}
          </Link>
          <p className={styles.specs}>{props.item.config || "Стандартная комплектация"}</p>
          <p className={styles.price}>
            {props.item.price.toLocaleString("ru-RU")} ₽ / шт
          </p>
        </div>
      </div>
      <div className={styles.wrapper}>
        <div className={styles.quantity}>{props.quantity} шт.</div>
        <div className={styles.sum}>
          {(props.item.price * props.quantity).toLocaleString("ru-RU")} ₽
        </div>
      </div>
    </div>
  );
}
