import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft, faArrowRight, faArrowRightLong } from "@fortawesome/free-solid-svg-icons";

import styles from "./Slider.module.css";
import pict1 from "./img/1.jpg";
import pict2 from "./img/2.webp";
import pict3 from "./img/3.jpg";
import pict4 from "./img/4.jpg";
import pict5 from "./img/5.webp";

const slides = [
  {
    image: pict1,
    kicker: "Новая коллекция",
    title: "Техника, которая работает на вас",
    text: "Комплектующие, периферия и готовые решения для работы, учёбы и игр.",
  },
  {
    image: pict2,
    kicker: "Собрать ПК",
    title: "Всё для сборки в одном месте",
    text: "Процессоры, видеокарты, память и корпуса — подберём совместимую конфигурацию.",
  },
  {
    image: pict3,
    kicker: "Для дома и офиса",
    title: "Комфорт в каждой детали",
    text: "Мониторы, клавиатуры и аксессуары, которые делают рабочий стол удобнее.",
  },
  {
    image: pict4,
    kicker: "Геймерам",
    title: "Максимум производительности",
    text: "Видеокарты и охлаждение для плавного кадра без лишнего шума.",
  },
  {
    image: pict5,
    kicker: "Быстрая доставка",
    title: "Заказ придёт вовремя",
    text: "Отправляем по России и бережно упаковываем каждую позицию.",
  },
];

export default function Slider() {
  const [current, setCurrent] = useState(0);

  const goNext = useCallback(() => {
    setCurrent((index) => (index + 1) % slides.length);
  }, []);

  const goPrev = () => {
    setCurrent((index) => (index - 1 + slides.length) % slides.length);
  };

  useEffect(() => {
    const timer = setInterval(goNext, 5500);
    return () => clearInterval(timer);
  }, [goNext]);

  const scrollToPicks = () => {
    document.getElementById("pick")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <section className={styles.section} aria-label="Подборки магазина">
      <div className={styles.viewport}>
        <div
          className={styles.track}
          style={{ transform: `translateX(-${current * 100}%)` }}
        >
          {slides.map((slide) => (
            <article className={styles.slide} key={slide.title}>
              <img className={styles.image} src={slide.image} alt="" />
              <div className={styles.overlay} />
              <div className={styles.content}>
                <span className={styles.kicker}>{slide.kicker}</span>
                <h1 className={styles.title}>{slide.title}</h1>
                <p className={styles.text}>{slide.text}</p>
                <div className={styles.buttons}>
                  <Link className={styles.primaryButton} to="/catalogue">
                    Перейти в каталог
                    <FontAwesomeIcon icon={faArrowRightLong} />
                  </Link>
                  <button type="button" className={styles.secondaryButton} onClick={scrollToPicks}>
                    Смотреть подборки
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>

        <div className={styles.controls}>
          <button type="button" className={styles.arrow} onClick={goPrev} aria-label="Предыдущий слайд">
            <FontAwesomeIcon icon={faArrowLeft} />
          </button>
          <button type="button" className={styles.arrow} onClick={goNext} aria-label="Следующий слайд">
            <FontAwesomeIcon icon={faArrowRight} />
          </button>
        </div>

        <div className={styles.dots} role="tablist" aria-label="Слайды">
          {slides.map((slide, index) => (
            <button
              key={slide.title}
              type="button"
              role="tab"
              aria-selected={index === current}
              aria-label={`Слайд ${index + 1}: ${slide.title}`}
              className={index === current ? `${styles.dot} ${styles.dotActive}` : styles.dot}
              onClick={() => setCurrent(index)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
