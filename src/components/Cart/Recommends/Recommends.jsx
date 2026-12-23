import styles from "./Recommends.module.css";

import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft, faArrowRight } from "@fortawesome/free-solid-svg-icons";

import { useRef } from "react";
import Item from "./../../MainPage/Catalogue/Item/Item";

export default function Recommends({ items = [] }) {
  const slider = useRef(null);

  const scroll = (direction) => {
    if (slider.current) {
      const distance = slider.current.clientWidth * 0.85;
      slider.current.scrollBy({ left: direction * distance, behavior: "smooth" });
    }
  };

  return (
    <section className={styles.container} aria-labelledby="recommends-title">
      <div className={styles.sliderText}>
        <div>
          <p className={styles.eyebrow}>Специально для вас</p>
          <h2 className={styles.title} id="recommends-title">Может заинтересовать</h2>
        </div>
        {items.length > 4 && (
          <div className={styles.arrows}>
            <button
              type="button"
              className={styles.arrowButton}
              onClick={() => scroll(-1)}
              aria-label="Предыдущие рекомендации"
            >
              <FontAwesomeIcon icon={faArrowLeft} />
            </button>
            <button
              type="button"
              className={styles.arrowButton}
              onClick={() => scroll(1)}
              aria-label="Следующие рекомендации"
            >
              <FontAwesomeIcon icon={faArrowRight} />
            </button>
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <p className={styles.empty}>Пока нет рекомендаций</p>
      ) : (
        <div className={styles.slider} ref={slider}>
          {items.map((item) => (
            <div className={styles.slide} key={item._id}>
              <Item good={item} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
