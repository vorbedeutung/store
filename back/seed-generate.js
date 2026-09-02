/* Генератор демо-данных для БД store.
   Генерирует: каталог товаров (150), пользователей (50), заказы (300),
   отзывы к товарам, скачивает картинки с loremflickr.com в back/public.
   Функции отображения/сервера НЕ трогает, только данные.
*/
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcrypt");
const { MongoClient, ObjectId } = require("mongodb");

const PUBLIC_DIR = path.resolve(__dirname, process.env.PUBLIC_DIR || "public");
const SERVER_URL = process.env.SERVER_URL || "http://localhost:3001";

/* -------------------- Константы генерации -------------------- */
const USERS_COUNT = 50;
const CATALOGUE_COUNT = 150;
const ORDERS_COUNT = 300;
const PASSWORD = "password123";

const CATEGORIES = [
  "Процессоры",
  "Видеокарты",
  "Материнские платы",
  "Оперативная память",
  "SSD",
  "Блоки питания",
  "Корпуса",
  "Кулеры",
  "Мониторы",
  "Клавиатуры",
  "Мыши",
  "Наушники",
  "Ноутбуки",
  "Роутеры",
  "Веб-камеры",
];

/* keyword для loremflickr по категории + запасные */
const KEYWORDS = {
  "Процессоры": ["cpu", "hardware", "technology", "computer"],
  "Видеокарты": ["gpu", "graphics", "technology", "computer"],
  "Материнские платы": ["motherboard", "circuit", "hardware", "technology"],
  "Оперативная память": ["ram", "memory", "hardware", "technology"],
  "SSD": ["harddrive", "storage", "hardware", "technology"],
  "Блоки питания": ["power", "hardware", "technology", "computer"],
  "Корпуса": ["computer", "technology", "hardware", "desk"],
  "Кулеры": ["fan", "cooling", "hardware", "technology"],
  "Мониторы": ["monitor", "screen", "computer", "technology"],
  "Клавиатуры": ["keyboard", "computer", "technology", "office"],
  "Мыши": ["mouse", "computer", "technology", "office"],
  "Наушники": ["headphones", "audio", "technology", "music"],
  "Ноутбуки": ["laptop", "computer", "technology", "notebook"],
  "Роутеры": ["router", "network", "technology", "computer"],
  "Веб-камеры": ["webcam", "camera", "technology", "computer"],
};

const WORDS_DESC = [
  "Отличное решение для сборки игрового ПК средней и верхней ценовой категории.",
  "Обеспечивает стабильную работу и хороший запас производительности.",
  "Пользуется стабильным спросом, отлично сочетается с другими комплектующими.",
  "Проверенное временем решение, редко вызывает нарекания пользователей.",
  "Хорошее соотношение цены и характеристик, подходит для модернизации.",
  "Подойдёт для рабочих станций и домашних мультимедийных систем.",
  "Выделяется надёжностью сборки и продуманной конструкцией.",
  "Рекомендуется для первых сборок благодаря простой установке.",
];

const ORDER_STATUS_TEXTS = [
  "На рассмотрении",
  "Доставляется",
  "Вручён",
  "Отменён",
];

/* Случайный выбор из массива */
const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const uid = () => Math.random().toString(36).slice(2, 10);
/* -------------------- Генерация пользователей -------------------- */
const FIRST_NAMES = [
  "Иван", "Пётр", "Сергей", "Андрей", "Алексей", "Дмитрий", "Николай", "Максим",
  "Владимир", "Егор", "Олег", "Павел", "Артём", "Роман", "Григорий", "Кирилл",
  "Михаил", "Виктор", "Антон", "Георгий", "Игорь", "Семён", "Юрий", "Тимофей",
];
const LAST_NAMES = [
  "Иванов", "Петров", "Сидоров", "Кузнецов", "Смирнов", "Васильев", "Фёдоров",
  "Морозов", "Волков", "Алексеев", "Лебедев", "Семёнов", "Егоров", "Павлов",
  "Козлов", "Степанов", "Николаев", "Орлов", "Андреев", "Макаров", "Никитин",
  "Захаров", "Белов", "Гусев", "Громов",
];

function generateUser(index) {
  const name = rand(FIRST_NAMES) + " " + rand(LAST_NAMES);
  const login = `user_${index + 1}_${uid()}`;
  return { name, login };
}

/* -------------------- Генерация товаров -------------------- */
const MODELS = {};
MODELS["Процессоры"] = [
  { brand: "Intel Core i5", model: ["-12400F", "-13400F", "-14400F", "-13600K"] },
  { brand: "Intel Core i7", model: ["-12700K", "-13700K", "-13700KF"] },
  { brand: "AMD Ryzen 5", model: [" 5600", " 7500F", " 7600", " 8400F"] },
  { brand: "AMD Ryzen 7", model: [" 5800X", " 7700X", " 7800X3D"] },
  { brand: "AMD Ryzen 9", model: [" 7900X", " 7950X"] },
];
MODELS["Видеокарты"] = [
  { brand: "NVIDIA GeForce RTX 4060", model: ["", " Ti", " OC"] },
  { brand: "NVIDIA GeForce RTX 4070", model: ["", " Ti", " Super"] },
  { brand: "NVIDIA GeForce RTX 4080", model: ["", " Super"] },
  { brand: "AMD Radeon RX 7600", model: [" XT", ""] },
  { brand: "AMD Radeon RX 7800", model: [" XT"] },
  { brand: "MSI Gaming X RTX 4060", model: ["", " Ti"] },
  { brand: "Gigabyte WindForce RTX 4070", model: ["", " Super"] },
];
MODELS["Материнские платы"] = [
  { brand: "MSI PRO B760M", model: ["-A", "-G", "-P"] },
  { brand: "ASUS Prime B650M", model: ["-A", "-K", "-R"] },
  { brand: "Gigabyte B650", model: [" Gaming X", " Aorus Elite"] },
  { brand: "ASRock B550M", model: [" Pro4", " Steel Legend"] },
  { brand: "MSI MAG Z790", model: [" Tomahawk", " Gaming"] },
  { brand: "ASUS ROG Strix X670E", model: ["-A Gaming", "-E Gaming"] },
];
MODELS["Оперативная память"] = [
  { brand: "Kingston Fury Beast", model: [" 16GB DDR4", " 32GB DDR4", " 16GB DDR5", " 32GB DDR5"] },
  { brand: "Corsair Vengeance", model: [" 16GB DDR4", " 32GB DDR4", " 32GB DDR5", " 64GB DDR5"] },
  { brand: "Samsung Galaxy", model: [" 16GB DDR4", " 32GB DDR4", " 32GB DDR5"] },
  { brand: "G.Skill Trident Z5", model: [" 32GB DDR5 6000", " 64GB DDR5 6400"] },
];
MODELS["SSD"] = [
  { brand: "Samsung 970 EVO", model: [" Plus 500GB", " Plus 1TB", " Plus 2TB"] },
  { brand: "Samsung 990 PRO", model: [" 1TB", " 2TB"] },
  { brand: "Kingston NV2", model: [" 500GB", " 1TB", " 2TB"] },
  { brand: "WD Black SN770", model: [" 1TB", " 2TB"] },
  { brand: "Crucial P3 Plus", model: [" 1TB", " 2TB", " 500GB"] },
];
MODELS["Блоки питания"] = [
  { brand: "Corsair RM750e", model: ["", " 2023"] },
  { brand: "Corsair RM850x", model: ["", " Shift"] },
  { brand: "Chieftec Polaris", model: [" 650W", " 750W", " 850W"] },
  { brand: "Deepcool DQ850-M", model: ["-V2L"] },
  { brand: "be quiet! Pure Power 12", model: [" M 750W", " M 850W"] },
];
MODELS["Корпуса"] = [
  { brand: "Deepcool Matrexx", model: [" 55", " 70"] },
  { brand: "Cougar MX", model: [" 330", " 340", " 660"] },
  { brand: "Fractal Design Pop Air", model: [" RGB", ""] },
  { brand: "Corsair 4000D", model: [" Airflow", " Airflow RGB"] },
  { brand: "Zalman S2", model: ["", " Plus"] },
];
MODELS["Кулеры"] = [
  { brand: "Deepcool AK400", model: ["", " Zero Dark"] },
  { brand: "Deepcool LS520", model: [" SE", ""] },
  { brand: "Arctic Liquid Freezer II", model: [" 240", " 360"] },
  { brand: "Noctua NH-U12S", model: [" chromax.black"] },
  { brand: "ID-Cooling SE-224", model: ["-XT", "-XTS"] },
];
MODELS["Мониторы"] = [
  { brand: "AOC 24G2", model: ["SP", "SPU"] },
  { brand: "LG UltraGear", model: [" 27GN800", " 24GN600"] },
  { brand: "Samsung Odyssey G5", model: [" 27\"", " 32\""] },
  { brand: "BenQ GW2480", model: ["", " Plus"] },
  { brand: "Dell S2721QS", model: ["", " H"] },
];
MODELS["Клавиатуры"] = [
  { brand: "Logitech G413", model: [" SE", " Carbon"] },
  { brand: "HyperX Alloy Origins", model: [" Core", " 65"] },
  { brand: "Razer BlackWidow V4", model: [" X", " 75%"] },
  { brand: "A4Tech Bloody S87", model: ["", " RGB"] },
  { brand: "Defender V21", model: ["", " Pro"] },
];
MODELS["Мыши"] = [
  { brand: "Logitech G502", model: [" Hero", " X"] },
  { brand: "Logitech G102", model: [" LIGHTSYNC", ""] },
  { brand: "Razer DeathAdder V2", model: ["", " X Hyperspeed"] },
  { brand: "A4Tech Bloody A70", model: ["", " Max"] },
  { brand: "SteelSeries Rival 3", model: ["", " Wireless"] },
];
MODELS["Наушники"] = [
  { brand: "HyperX Cloud II", model: ["", " Wireless"] },
  { brand: "Logitech G435", model: [" LIGHTSPEED"] },
  { brand: "Razer Kraken X", model: ["", " Lite"] },
  { brand: "Sony WH-CH520", model: ["", " B"] },
  { brand: "SteelSeries Arctis 1", model: ["", " Wireless"] },
];
MODELS["Ноутбуки"] = [
  { brand: "Lenovo IdeaPad 5", model: [" Pro 14", " Slim 15"] },
  { brand: "ASUS VivoBook 16", model: [" X1605", " M1605"] },
  { brand: "HP Pavilion 15", model: ["-eg", "-eh"] },
  { brand: "Acer Aspire 5", model: ["-A515", "-A517"] },
  { brand: "MSI Katana 17", model: [" B13V", " B12V"] },
];
MODELS["Роутеры"] = [
  { brand: "TP-Link Archer AX55", model: ["", " Pro"] },
  { brand: "TP-Link Archer C80", model: ["", " V2"] },
  { brand: "ASUS RT-AX55", model: ["", " RX"] },
  { brand: "Keenetic Giga", model: [" KN-1010", " KN-1110"] },
];
MODELS["Веб-камеры"] = [
  { brand: "Logitech C920", model: ["", " Pro"] },
  { brand: "Logitech C270", model: [" HD"] },
  { brand: "A4Tech PK-910H", model: ["", " Pro"] },
  { brand: "Defender G-lens 2457", model: ["", " HD"] },
  { brand: "Razer Kiyo X", model: ["", " HD"] },
];

function generateItem(index) {
  const category = CATEGORIES[index % CATEGORIES.length];
  const specs = rand(MODELS[category]);
  const itemTitle = specs.brand + rand(specs.model);
  const price = randInt(1500, 140000) + 50 * randInt(0, 9);
  const config = (
    specs.brand.split(" ")[0] + " / " + rand([
      "LGA1700", "LGA1200", "AM4", "AM5", "PCIe 4.0", "PCIe 5.0",
      "DDR4", "DDR5", "NVMe", "USB 3.2", "Wi-Fi 6", "Bluetooth 5.2",
    ])
  );
  const desc = rand(WORDS_DESC) + " " + rand(WORDS_DESC) + " Категория: " + category + ".";
  return { title: itemTitle, config, price, desc, category };
}

/* -------------------- Скачивание картинок c loremflickr -------------------- */
async function downloadImage(url, filePath, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 500) throw new Error("файл слишком мал");
    fs.writeFileSync(filePath, buf);
    return buf.length;
  } finally {
    clearTimeout(timer);
  }
}

async function downloadForItem(i, category, attempts = 4) {
  const keywords = KEYWORDS[category] || ["computer", "technology"];
  const fileName = `seed_${i}.jpg`;
  const filePath = path.join(PUBLIC_DIR, fileName);
  if (fs.existsSync(filePath)) {
    return fileName; // уже скачано при прошлом запуске
  }
  let lastErr = null;
  for (let a = 0; a < attempts; a++) {
    const kw = keywords[a % keywords.length];
    const lock = i * 7 + a;
    const url = `https://loremflickr.com/640/480/${encodeURIComponent(kw)}?lock=${lock}`;
    try {
      await downloadImage(url, filePath);
      return fileName;
    } catch (err) {
      lastErr = err;
    }
  }
  console.warn(`  [warn] картинка ${i} (${category}): ${lastErr.message}`);
  return fileName; // вернём имя, даже если скачать не удалось (покажет заглушку)
}

/* -------------------- Даты -------------------- */
function randomDate() {
  // случайная дата в диапазоне последнего года
  const now = Date.now();
  const day = 1000 * 60 * 60 * 24;
  const t = now - Math.floor(Math.random() * 365) * day - Math.floor(Math.random() * day);
  const d = new Date(t);
  const dd = d.getDate();
  const mm = d.getMonth() + 1;
  const yyyy = d.getFullYear();
  return `${dd}.${mm}.${yyyy}`; // формат как в back/app.js (addOrder)
}
/* -------------------- Отзывы -------------------- */
const REVIEW_TEXTS = [
  "Товар приехал быстро, всё работает отлично.",
  "Взял по совету друга, покупкой доволен.",
  "За такую цену просто отличный вариант.",
  "Упаковка целая, сам товар без повреждений.",
  "Работает стабильно, рекомендую.",
  "Второй раз покупаю данную модель, всё устраивает.",
  "Немного шумноват, но за свои деньги хорош.",
  "Менеджеры подобрали лучшую конфигурацию.",
  "Доставили в срок, нареканий нет.",
  "Отличное качество сборки, упакован надёжно.",
];
const REVIEW_RATINGS = [4, 4, 5, 5, 3, 5, 4, 5];
const CATEGORIES_POOL = [
  "Процессоры", "Накопители", "Память", "Гейминг", "Домашний ПК",
  "Офис", "Периферия", "Игровая периферия", "Сети", "Аксессуары",
];

function generateReviews(count, userIds) {
  const reviews = [];
  for (let i = 0; i < count; i++) {
    const date = new Date(Date.now() - i * 1000 * 60 * 60 * 24 * randInt(1, 120));
    reviews.push({
      user: rand(userIds),
      text: rand(REVIEW_TEXTS),
      rating: rand(REVIEW_RATINGS),
      date: date.toISOString(),
    });
  }
  return reviews;
}

/* -------------------- Основная логика -------------------- */
async function main() {
  if (!fs.existsSync(PUBLIC_DIR)) fs.mkdirSync(PUBLIC_DIR, { recursive: true });

  console.log("1/4 Скачиваю картинки с loremflickr.com (это займёт время)…");
  const startDl = Date.now();
  const images = [];
  const dlPool = 10; // параллельность
  for (let i = 0; i < CATALOGUE_COUNT; i += dlPool) {
    const batch = [];
    for (let j = 0; j < dlPool && i + j < CATALOGUE_COUNT; j++) {
      const idx = i + j;
      const item = generateItem(idx);
      batch.push(downloadForItem(idx, item.category).then((name) => ({ idx, name })));
    }
    const res = await Promise.all(batch);
    for (const r of res) images[r.idx] = r.name;
    const done = Math.min(i + dlPool, CATALOGUE_COUNT);
    if (done % 30 === 0) console.log(`  …скачано ${done}/${CATALOGUE_COUNT}`);
  }
  console.log(`  готово за ${((Date.now() - startDl) / 1000).toFixed(1)} c`);

  console.log("2/4 Генерирую товары и пользователей…");
  const usersDocs = [];
  for (let i = 0; i < USERS_COUNT; i++) {
    const { name, login } = generateUser(i);
    const password = await bcrypt.hash(PASSWORD, +process.env.PASSWORD_SALT_ROUNDS || 10);
    const isAdmin = i === 0;
    usersDocs.push({
      name, login, password,
      role: isAdmin ? "admin" : (i % 10 === 0 ? "moder" : "user"),
      cart: [],
      favs: [],
      favorites: [],
      favCategories: [],
      isBlocked: !isAdmin && i % 9 === 0,
    });
  }

  const catalogueDocs = [];
  for (let i = 0; i < CATALOGUE_COUNT; i++) {
    const item = generateItem(i);
    const extra = rand([
      [],
      [rand(CATEGORIES_POOL)],
      [rand(CATEGORIES_POOL), rand(CATEGORIES_POOL)],
    ]);
    catalogueDocs.push({
      title: item.title,
      config: item.config,
      price: item.price,
      desc: item.desc,
      img: `${SERVER_URL}/${images[i]}`,
      categories: [item.category, ...extra],
      reviews: [],
    });
  }
  console.log(`  товаров: ${catalogueDocs.length}, пользователей: ${usersDocs.length}`);
  console.log("  пример товара:", JSON.stringify(catalogueDocs[0]).slice(0, 200));

  console.log("3/4 Подключаюсь к MongoDB и вставляю…");
  const client = new MongoClient(process.env.DB_URL, { serverSelectionTimeoutMS: 8000 });
  await client.connect();
  const db = client.db(process.env.DB_NAME);

  const userCollection = db.collection("users");
  const existingLogins = await userCollection.find({}, { projection: { login: 1 } }).toArray();
  const loginSet = new Set(existingLogins.map((u) => u.login));
  const finalUsers = usersDocs.filter((u) => !loginSet.has(u.login));
  if (finalUsers.length) await userCollection.insertMany(finalUsers);
  console.log(`  вставлено пользователей: ${finalUsers.length} (было ${existingLogins.length})`);

  const allUsers = await userCollection.find({}).toArray();
  const normalUsers = allUsers.filter((u) => u.role !== "admin").map((u) => u._id);

  const catalogueCollection = db.collection("catalogue");
  const existingCatalogue = await catalogueCollection.countDocuments();
  if (existingCatalogue > 0) {
    console.log(`  ⚠ коллекция catalogue уже содержит ${existingCatalogue} записей — каталог пропущен`);
  } else {
    if (catalogueDocs.length) await catalogueCollection.insertMany(catalogueDocs);
    console.log(`  вставлено товаров: ${catalogueDocs.length}`);
  }
  const catalogue = await catalogueCollection.find({}).toArray();

  // наполняем часть пользователей реальными товарами в корзине и избранном
  let withCartCount = 0;
  const userCollection2 = userCollection;
  for (const u of allUsers) {
    if (Math.random() > 0.3) continue;
    const cartItems = [];
    const favItems = [];
    const favCats = [];
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    for (let k = 0; k < randInt(1, 3); k++) {
      const it = pick(catalogue);
      if (it) cartItems.push({ _id: it._id, num: randInt(1, 3) });
    }
    for (let k = 0; k < randInt(0, 4); k++) {
      const it = pick(catalogue);
      if (it) favItems.push(it._id);
    }
    const cats = catalogue.filter((c) => Math.random() < 0.3).map((c) => c.categories);
    for (const cs of cats) for (const c of cs) if (!favCats.includes(c)) favCats.push(c);
    await userCollection2.updateOne(
      { _id: u._id },
      { $set: { cart: cartItems, favorites: favItems, favs: favItems, favCategories: favCats } }
    );
    withCartCount++;
  }
  console.log(`  корзины/избранное наполнены у ${withCartCount} пользователей`);

  const reviewTargetCount = Math.floor(catalogue.length * 0.3);
  const reviewed = catalogue.slice(0, reviewTargetCount);
  for (const item of reviewed) {
    await catalogueCollection.updateOne(
      { _id: item._id },
      { $set: { reviews: generateReviews(randInt(1, 4), normalUsers) } }
    );
  }
  console.log(`  отзывы добавлены к ${reviewed.length} товарам`);

  const ordersCollection = db.collection("orders");
  const existingOrders = await ordersCollection.countDocuments();
  if (existingOrders > 0) {
    console.log(`  ⚠ коллекция orders уже содержит ${existingOrders} записей — заказы пропущены`);
  } else {
    const orderDocs = [];
    for (let i = 0; i < ORDERS_COUNT; i++) {
      const cart = [];
      const itemsInOrder = randInt(1, 5);
      const shuffled = [...catalogue].sort(() => Math.random() - 0.5);
      for (let k = 0; k < itemsInOrder; k++) {
        cart.push({ _id: shuffled[k]._id, num: randInt(1, 3) });
      }
      orderDocs.push({ cart, user: rand(normalUsers), date: randomDate(), status: randInt(0, 3) });
    }
    await ordersCollection.insertMany(orderDocs);
    console.log(`  вставлено заказов: ${orderDocs.length}`);
  }

  await client.close();
  console.log("Готово! Данные сгенерированы и записаны в БД.");
}

main().catch((err) => {
  console.error("Ошибка:", err);
  process.exit(1);
});