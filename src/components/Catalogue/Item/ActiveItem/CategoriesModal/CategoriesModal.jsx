import { useState } from "react";
import styles from "./CategoriesModal.module.css";

export default function CategoriesModal({
  initialCategories,
  onConfirm,
  onCancel,
}) {
  const [localCategories, setLocalCategories] = useState(
    initialCategories || [],
  );

  const allCategories = [
    "периферия",
    "мышь",
    "клавиатура",
    "проводное",
    "беспроводное",
    "процессор",
    "игровое",
    "офисное",
    "надёжное",
    "новое",
    "старое",
    "производительное",
    "экономное",
    "монитор",
    "ноутбук",
    "USB",
    "HDMI",
    "SSD",
    "HDD",
    "материнская плата",
    "видеокарта",
    "оперативная память",
    "блок питания",
    "охлаждение",
    "пылеустойчивое",
    "подсветка",
    "эргономика",
    "аксессуары",
    "разгоняемое",
    "мобильное",
  ];

  function toggleCategory(category) {
    if (localCategories.includes(category)) {
      setLocalCategories(localCategories.filter((c) => c !== category));
    } else {
      setLocalCategories([...localCategories, category]);
    }
  }

  return (
    <div className={styles.modal}>
      <div
        className={styles.content}
        role="dialog"
        aria-modal="true"
        aria-labelledby="categories-modal-title"
      >
        <h2 className={styles.title} id="categories-modal-title">Выберите категории</h2>
        <p className={styles.hint}>Отмечено: {localCategories.length}</p>
        <div className={styles.list}>
          {allCategories.map((category) => (
            <label
              className={localCategories.includes(category)
                ? `${styles.chip} ${styles.chipActive}`
                : styles.chip}
              key={category}
            >
              <input
                type="checkbox"
                checked={localCategories.includes(category)}
                onChange={() => toggleCategory(category)}
              />
              {category}
            </label>
          ))}
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.cancel} onClick={onCancel}>
            Отмена
          </button>
          <button type="button" className={styles.confirm} onClick={() => onConfirm(localCategories)}>
            Подтвердить
          </button>
        </div>
      </div>
    </div>
  );
}
