import styles from "./Recommends.module.css";

import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft, faArrowRight } from "@fortawesome/free-solid-svg-icons";

import { useEffect, useRef, useState } from "react";
import Item from "./../../MainPage/Catalogue/Item/Item";

const VISIBLE_ITEMS = 4;

export default function Recommends({ items = [] }) {
  const [index, setIndex] = useState(0);
  const slider = useRef(null);
  const maxIndex = Math.max(0, items.length - VISIBLE_ITEMS);

  useEffect(() => {
    setIndex(current => Math.min(current, maxIndex));
  }, [maxIndex]);

  useEffect(() => {
    if (slider.current) {
      slider.current.style.transform = `translateX(calc(${-index * 23}% - ${20 * index}px - 10px))`;
    }
  }, [index]);

  const rotateBackward = () => {
    setIndex(current => Math.max(0, current - 1));
  };

  const rotateForward = () => {
    setIndex(current => Math.min(maxIndex, current + 1));
  };

  return (
    <div className={styles.container}>
      <div className={styles.sliderText}>
        <div>Может заинтересовать</div>
        {items.length > VISIBLE_ITEMS && (
          <div className={styles.arrows}>
            <FontAwesomeIcon
              icon={faArrowLeft}
              className={index === 0 ? styles.arrowDisabled : undefined}
              onClick={rotateBackward}
            />
            <FontAwesomeIcon
              icon={faArrowRight}
              className={index === maxIndex ? styles.arrowDisabled : undefined}
              onClick={rotateForward}
            />
          </div>
        )}
      </div>
      {items.length === 0 ? (
        <p className={styles.empty}>Пока нет рекомендаций</p>
      ) : (
        <div className={styles.slider}>
          <div ref={slider} className={styles.wrapper}>
            {items.map((item) => (
              <Item key={item._id} good={item} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
