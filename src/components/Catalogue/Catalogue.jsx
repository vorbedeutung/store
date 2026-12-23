import { useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { useEffect, useState, useMemo } from "react";
import { getCatalogue as getCatalogueAPI } from "../../APIHandlers/CatalogueAPI";
import { setCatalogue, addToCatalogue } from "../../store/CatalogueSlice";
import ActiveItem from "./Item/ActiveItem/ActiveItem";
import Item from "./Item/Item";
import styles from "./Catalogue.module.css";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faChevronLeft, faChevronRight, faPlus } from "@fortawesome/free-solid-svg-icons";

export default function Catalogue() {
  const catalogue = useSelector((state) => state.catalogue.items);
  const cart = useSelector((state) => state.profile.cart);
  const profile = useSelector((state) => state.profile);

  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [activeItem, setActiveItem] = useState(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [sortBy, setSortBy] = useState("price");
  const [sortOrder, setSortOrder] = useState("asc");
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");

  useEffect(() => {
    async function getSetCatalogue() {
      const loadedCatalogue = await getCatalogueAPI(navigate);
      if (loadedCatalogue !== null) {
        dispatch(setCatalogue(loadedCatalogue));
      }
    }
    getSetCatalogue();
  }, [dispatch, navigate]);

  const allCategories = useMemo(() =>
    [...new Set(catalogue.flatMap((item) => item.categories || []))],
  [catalogue]);

  const processedCatalogue = useMemo(() => {
    let filtered = [...catalogue];

    if (selectedCategories.length > 0) {
      filtered = filtered.filter((item) =>
        item.categories?.some((cat) => selectedCategories.includes(cat)));
    }

    filtered = filtered.filter((item) => {
      const price = item.price || 0;
      const min = minPrice ? Number(minPrice) : -Infinity;
      const max = maxPrice ? Number(maxPrice) : Infinity;
      return price >= min && price <= max;
    });

    return filtered.sort((a, b) => {
      const valA = a[sortBy];
      const valB = b[sortBy];

      if (typeof valA === "string" && typeof valB === "string") {
        return sortOrder === "asc"
          ? valA.localeCompare(valB)
          : valB.localeCompare(valA);
      }
      return sortOrder === "asc" ? valA - valB : valB - valA;
    });
  }, [catalogue, selectedCategories, minPrice, maxPrice, sortBy, sortOrder]);

  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentItems = processedCatalogue.slice(indexOfFirstItem, indexOfLastItem);
  const totalPages = Math.max(1, Math.ceil(processedCatalogue.length / itemsPerPage));

  useEffect(() => setCurrentPage(1), [
    selectedCategories,
    minPrice,
    maxPrice,
    sortBy,
    sortOrder,
    itemsPerPage,
  ]);

  function addItemWithNoSave() {
    dispatch(addToCatalogue({ _id: 1, price: 0 }));
    setActiveItem(1);
  }

  function getQuantity(id) {
    const item = cart.find((cartItem) => cartItem._id === id);
    return item ? item.num : 0;
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Ассортимент</p>
          <h1 className={styles.title}>Каталог товаров</h1>
          <p className={styles.subtitle}>
            Найдено товаров: <strong>{processedCatalogue.length}</strong>
          </p>
        </div>
        {profile.role === "moder" && (
          <button type="button" className={styles.addButton} onClick={addItemWithNoSave}>
            <FontAwesomeIcon icon={faPlus} />
            Добавить товар
          </button>
        )}
      </div>

      <div className={styles.controls}>
        <div className={styles.controlRow}>
          <div className={styles.sorting}>
            <span className={styles.controlLabel}>Сортировка</span>
            <div className={styles.selectGroup}>
              <select
                aria-label="Поле сортировки"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
              >
                <option value="price">Цена</option>
                <option value="title">Название</option>
              </select>
              <select
                aria-label="Направление сортировки"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
              >
                <option value="asc">По возрастанию</option>
                <option value="desc">По убыванию</option>
              </select>
            </div>
          </div>

          <div className={styles.priceBlock}>
            <span className={styles.controlLabel}>Цена, ₽</span>
            <div className={styles.priceFilter}>
              <input
                type="number"
                min="0"
                placeholder="От"
                aria-label="Минимальная цена"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
              />
              <span>—</span>
              <input
                type="number"
                min="0"
                placeholder="До"
                aria-label="Максимальная цена"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className={styles.filters}>
          <span className={styles.controlLabel}>Категории</span>
          <div className={styles.categoryFilter}>
            {allCategories.map((cat) => (
              <label
                key={cat}
                className={selectedCategories.includes(cat)
                  ? `${styles.categoryChip} ${styles.categoryChipActive}`
                  : styles.categoryChip}
              >
                <input
                  type="checkbox"
                  checked={selectedCategories.includes(cat)}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setSelectedCategories((prev) =>
                      checked
                        ? [...prev, cat]
                        : prev.filter((c) => c !== cat)
                    );
                  }}
                />
                {cat}
              </label>
            ))}
          </div>
        </div>
      </div>

      {currentItems.length === 0 && (
        <div className={styles.empty}>
          <p>По выбранным параметрам товары не найдены.</p>
          <button
            type="button"
            className={styles.resetButton}
            onClick={() => {
              setSelectedCategories([]);
              setMinPrice("");
              setMaxPrice("");
            }}
          >
            Сбросить фильтры
          </button>
        </div>
      )}

      <div className={styles.items}>
        {currentItems.map((item) =>
          activeItem === item._id ? (
            <div className={styles.activeWrapper} key={item._id}>
              <ActiveItem
                newItem={item._id === 1}
                setActiveItem={setActiveItem}
                item={item}
              />
            </div>
          ) : (
            <Item
              setActiveItem={setActiveItem}
              key={item._id}
              item={item}
              quantity={getQuantity(item._id)}
            />
          )
        )}
      </div>

      <div className={styles.paginationControls}>
        <div className={styles.pageSizeSelector}>
          <span>Показывать по:</span>
          <select
            aria-label="Количество товаров на странице"
            value={itemsPerPage}
            onChange={(e) => setItemsPerPage(Number(e.target.value))}
          >
            <option value={5}>5</option>
            <option value={10}>10</option>
            <option value={20}>20</option>
            <option value={50}>50</option>
          </select>
        </div>

        <div className={styles.pagination}>
          <button
            type="button"
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            aria-label="Предыдущая страница"
          >
            <FontAwesomeIcon icon={faChevronLeft} />
            Назад
          </button>

          <span>
            Страница <strong>{currentPage}</strong> из {totalPages}
          </span>

          <button
            type="button"
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            disabled={currentPage >= totalPages}
            aria-label="Следующая страница"
          >
            Вперёд
            <FontAwesomeIcon icon={faChevronRight} />
          </button>
        </div>
      </div>
    </div>
  );
}
