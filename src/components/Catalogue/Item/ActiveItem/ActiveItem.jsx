import styles from "./ActiveItem.module.css";
import defImg from "./../../../../img/default.png";
import { useState } from "react";
import {
  addToCatalogue,
  updateCatalogue,
} from "../../../../APIHandlers/CatalogueAPI";
import {
  deleteFromCatalogue,
  setCatalogue,
} from "../../../../store/CatalogueSlice";
import { useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import CategoriesModal from "./CategoriesModal/CategoriesModal";

export default function ActiveItem(props) {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const [itemTitle, setItemTitle] = useState(props.item.title);
  const [itemConfig, setItemConfig] = useState(props.item.config);
  const [itemPrice, setItemPrice] = useState(props.item.price);
  const [itemDesc, setItemDesc] = useState(props.item.desc);
  const [categories, setCategories] = useState(props.item.categories || []);

  const [imgEncoded, setImgEncoded] = useState();
  const [isModalOpen, setIsModalOpen] = useState(false);

  function handleImg(e) {
    const reader = new FileReader();
    const f = e.target.files[0];

    reader.onload = function (event) {
      setImgEncoded(event.target.result);
    };
    if (f) {
      reader.readAsDataURL(f);
    }
  }

  async function updateItem(e) {
    e.preventDefault();
    const catalogue = await updateCatalogue(
      {
        _id: props.item._id,
        title: itemTitle,
        config: itemConfig,
        price: itemPrice,
        desc: itemDesc,
        img: imgEncoded,
        categories,
      },
      navigate,
    );
    if (catalogue !== null) {
      dispatch(setCatalogue(catalogue));
    }
    props.setActiveItem(null);
  }

  async function addItem(e) {
    e.preventDefault();
    const catalogue = await addToCatalogue(
      {
        title: itemTitle,
        config: itemConfig,
        price: itemPrice,
        desc: itemDesc,
        img: imgEncoded,
        categories,
      },
      navigate,
    );
    if (catalogue !== null) {
      dispatch(setCatalogue(catalogue));
    }
    props.setActiveItem(null);
  }

  function cancel() {
    if (props.newItem) {
      dispatch(deleteFromCatalogue(props.item._id));
    }
    props.setActiveItem(null);
  }

  return (
    <form
      className={styles.item}
      onSubmit={(e) => (props.newItem ? addItem(e) : updateItem(e))}
    >
      <div className={styles.heading}>
        <h3 className={styles.formTitle}>
          {props.newItem ? "Новый товар" : "Редактирование товара"}
        </h3>
        <div className={styles.actions}>
          <button type="button" className={styles.neutral} onClick={() => setIsModalOpen(true)}>
            Категории
          </button>
          <button type="submit" className={styles.confirm}>
            Сохранить
          </button>
          <button type="button" className={styles.cancel} onClick={cancel}>
            Отмена
          </button>
        </div>
      </div>

      <div className={styles.content}>
        <div className={styles.preview}>
          <img className={styles.img} src={imgEncoded ?? props.item.img ?? defImg} alt={props.item.title} />
          <label className={styles.fileLabel}>
            Загрузить изображение
            <input
              className={styles.fileInput}
              onChange={handleImg}
              type="file"
              accept="image/png, image/jpeg"
            />
          </label>
          {categories.length > 0 && (
            <div className={styles.categoryList}>
              {categories.map((category) => (
                <span className={styles.category} key={category}>{category}</span>
              ))}
            </div>
          )}
        </div>

        <div className={styles.fields}>
          <label className={styles.field}>
            <span>Название товара</span>
            <input
              required
              onChange={(e) => setItemTitle(e.target.value)}
              value={itemTitle}
              placeholder="Например, Игровая мышь"
            />
          </label>

          <div className={styles.fieldRow}>
            <label className={styles.field}>
              <span>Характеристики</span>
              <input
                required
                onChange={(e) => setItemConfig(e.target.value)}
                value={itemConfig ?? ""}
                placeholder="Например, 8000 DPI, USB"
              />
            </label>
            <label className={styles.field}>
              <span>Цена, ₽</span>
              <input
                required
                type="number"
                min="0"
                onChange={(e) => setItemPrice(e.target.value)}
                value={itemPrice}
              />
            </label>
          </div>

          <label className={styles.field}>
            <span>Описание</span>
            <textarea
              required
              rows={4}
              onChange={(e) => setItemDesc(e.target.value)}
              value={itemDesc}
              placeholder="Расскажите о товаре"
            />
          </label>
        </div>
      </div>

      {isModalOpen && (
        <CategoriesModal
          initialCategories={categories}
          onConfirm={(updatedCategories) => {
            setCategories(updatedCategories);
            setIsModalOpen(false);
          }}
          onCancel={() => setIsModalOpen(false)}
        />
      )}
    </form>
  );
}
