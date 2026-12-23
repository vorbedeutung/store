import styles from "./About.module.css";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faHeadset, faShieldHalved, faStore, faTruckFast } from "@fortawesome/free-solid-svg-icons";
import { Link } from "react-router-dom";

const features = [
  {
    icon: faStore,
    title: "Проверенный ассортимент",
    text: "Только актуальные модели комплектующих и периферии.",
  },
  {
    icon: faHeadset,
    title: "Поможем с выбором",
    text: "Подскажем совместимые детали и соберём конфигурацию.",
  },
  {
    icon: faTruckFast,
    title: "Доставка по России",
    text: "Бережно упакуем заказ и отправим удобной службой.",
  },
];

export default function About() {
  return (
    <section className={styles.container} aria-labelledby="about-title">
      <div className={styles.intro}>
        <span className={styles.badge}>
          <FontAwesomeIcon icon={faShieldHalved} />
          О магазине
        </span>
        <h2 className={styles.title} id="about-title">
          Всё для вашего компьютера — в одном месте
        </h2>
        <p className={styles.description}>
          Store помогает собрать надёжный компьютер, обновить рабочее место или выбрать
          подарок. В каталоге — комплектующие, периферия и аксессуары от проверенных
          производителей, а наши рекомендации подскажут, с чего начать.
        </p>
        <Link className={styles.link} to="/catalogue">
          Подробнее о каталоге
        </Link>
      </div>

      <div className={styles.features}>
        {features.map((feature) => (
          <article className={styles.feature} key={feature.title}>
            <span className={styles.icon}>
              <FontAwesomeIcon icon={feature.icon} />
            </span>
            <div>
              <h3 className={styles.featureTitle}>{feature.title}</h3>
              <p className={styles.featureText}>{feature.text}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
