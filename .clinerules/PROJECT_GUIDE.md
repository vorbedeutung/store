# Справочник по проекту «Store» (опорный файл)

> **Назначение**: опорный документ с анализом проекта. Ничего не менять в коде —
> только использовать как источник знаний при последующих задачах.
> Создан: 2026-09-02, ветка `AI`, HEAD `82ac1e4`.

---

## 1. Суть проекта

Интернет-магазин компьютерных комплектующих («Store») с пользовательской частью
(каталог, карточка товара, корзина, избранное, отзывы, заказы) и административно-
модераторской частью (управление пользователями/ролями, редактирование каталога,
отчёты по продажам).

- Фронтенд: React SPA (Create React App, `react-scripts` 5), Redux Toolkit.
- Бэкенд: Node.js + Express 4, MongoDB (драйвер `mongodb` 6, без Mongoose),
  JWT-аутентификация через cookie, bcrypt для паролей.
- Двухпроцессная схема запуска: сервер (порт 3001) + клиент (порт 3000).

---

## 2. Структура репозитория

```
store/
├── src/                     # Фронтенд (React)
│   ├── APIHandlers/         # Обёртки над fetch (Utils + по-модульно)
│   ├── components/          # UI-компоненты
│   │   ├── Header/  Footer/  MainPage/{Slider,Catalogue,About}/
│   │   ├── Catalogue/  ItemCard/  Cart/  Orders/  Users/
│   │   ├── Profile/{Auth,Registration}/
│   │   ├── ReportButton/ + DateRangeModel/
│   ├── store/               # Redux Toolkit: store.js + 4 слайса
│   ├── Fonts/  img/  App.js  index.js  App.css  index.css
├── back/                    # Бэкенд (Express + MongoDB) — АКТУАЛЬНЫЙ
│   ├── app.js               # всё API в одном файле (роуты, JWT, bcrypt)
│   ├── DAO/mongo.js         # класс DAO: все запросы к MongoDB
│   ├── filters/             # authFilter, adminFilter (roleFilter)
│   ├── fsHandlers/ImageHandler.js  # сохранение base64-картинок
│   ├── public/              # загруженные изображения товаров (статик)
│   ├── .env                 # конфигурация (ЗАКОММИЧЕН, содержит секреты)
│   └── package.json
├── backPG/                  # СТАРЫЙ бэкенд (копия back/, НЕ используется)
│   ├── app.js, DAO/, filters/, fsHandlers/, public/  (+ node_modules в git!)
│   └── — отличается от back/: без точек с запятой, console.log(process.env),
│         отступы, в README описана как PostgreSQL-версия, но код — дубль Mongo
└── public/                  # базовые файлы CRA (index.html, favicon, manifest)
```

Служебные файлы: `package.json` (root), `.gitignore`, `.editorconfig`,
`.pretiierrc` (опечатка в имени! `semi: false`), `.eslintrc.json`
(ФАКТИЧЕСКИ игнорируется: в `.gitignore` указан `.eslintrc.json`,
а `package.json` root подключает `react-app` конфиг).

---

## 3. Запуск и окружение (из README + файлов)

1. Бэкенд: `cd back & npx nodemon app.js` (или `node app.js`).
2. Фронтенд: `npm start` в корне (CRA dev-server, порт 3000).
   Prod-сборка: `npm run build` в корне — **не обслуживается** бэкендом
   (express отдаёт только `back/public`).
3. БД: MongoDB локально на `mongodb://127.0.0.1:27017/`, БД `store`.
4. Первый админ вставляется вручную (запрос из README): `loginadmin` / `password`
   (`$2b$10$.Y0reND…`), `loginmoder` (роль `moder`), пароли — bcrypt.
5. Команды линта/формата: `npm run lint`, `npm run lint:fix` (root, только `src/**`),
   бэкенд — eslint+prettier в `back/package.json` (devDeps установлены).

### `back/.env` (закоммичен)
```
TOKEN_SECRET=topsecret        # секрет JWT — учебный хардкод
PORT=3001
DB_URL=mongodb://127.0.0.1:27017/
DB_NAME=store
TOKEN_NAME=storeToken         # имя cookie
PUBLIC_DIR=public             # статика (папка картинок)
CLIENT_URL=http://localhost:3000
SERVER_URL=http://localhost:3001
PASSWORD_SALT_ROUNDS=10
TOKEN_ALGORITHM=HS256
```

### API-базовый URL (жёстко в коде)
`src/APIHandlers/Utils.js`: `fetch("http://localhost:3001/" + href)`,
`credentials: "include"`, Content-Type: application/json.

---

## 4. Бэкенд

### 4.1 authFilter (глобальный, `app.use(authFilter)`)
- Пропускает без токена только пути, начинающиеся с:
  `/catalogue`, `/auth`, `/registration`, `/recommendations`.
- Иначе требует JWT из cookie `storeToken`, верифицирует его и кладёт
  `req.body.user = decoded` (`{login, role}`).
- На провал — `401`.

### 4.2 roleFilter (middleware, `back/filters/adminFilter.js`)
- `roleFilter(role)` — сравнение `req.body.user.role === role`, иначе `403`.
- Используется: `/users` (GET/PUT), `/orders/all` (GET), `/orders` (PUT), `/report` (GET) — только `"admin"`.
### 4.3 API-эндпоинты (`back/app.js`, всё в одном файле)

| Метод | Путь | Доступ | Описание |
|---|---|---|---|
| POST | `/auth` | публично | вход (bcrypt.compare), при `isBlocked` → 403, выдаёт cookie JWT (24 ч) и JSON пользователя |
| POST | `/registration` | публично | проверка занятости логина (401), bcrypt-хеш, вставка user |
| GET | `/recommendations` | публично/авторизация опц. | JWT из cookie (если есть) → `DAO.getRecommendations(login)`, иначе весь каталог |
| GET | `/catalogue` | публично | весь каталог, сортировка `_id:-1`, отзывы обогащены автором |
| GET | `/catalogue/:itemId` | публично/авторизация опц. | товар + **сайд-эффект**: категории смотрящего пишутся в `favCategories` (очередь 10) |
| PUT | `/catalogue` | авторизация | редактирование товара (base64-картинка → файл, `SERVER_URL`-ссылка) |
| POST | `/catalogue` | авторизация | добавление товара (с картинкой) |
| DELETE | `/catalogue` | авторизация | удаление товара (файл картинки остаётся на диске) |
| POST | `/catalogue/:itemId/reviews` | авторизация | добавление отзыва `{user, text, rating, date}` |
| PUT | `/cart` | авторизация | `{_id, toAdd}` → +1/убрать, возвращает cart |
| DELETE | `/cart` | авторизация | очистка корзины |
| PUT | `/favs` | авторизация | `{_id, toAdd}` → избранное, возвращает favs |
| GET | `/users` | **admin** | список пользователей (без паролей) |
| PUT | `/users` | **admin** | `action:"block"` (`{toBlock}`) или `action:"role"` (`role` в admin/moder/user) |
| GET | `/users/me` | авторизация | текущий пользователь |
| GET | `/orders/all` | **admin** | заказы с обогащёнными user и cart |
| GET | `/orders/me` | авторизация | заказы по логину |
| POST | `/orders` | авторизация | создание заказа: `{cart, userID, date д.м.гггг, status:0}` |
| PUT | `/orders` | **admin** | смена статуса 0..3 |
| GET | `/report` | **admin** | отчёт по продажам: `?startDate&endDate` (ISO), sold/inCarts/inFavorites по товарам |

Примечания/наблюдения:
- Защита PUT/POST/DELETE `/catalogue` и POST `/orders` — только авторизация,
  роль на сервере НЕ проверяется (фронт скрывает кнопки от не-модера).
- В `back/package.json` нет скрипта `lint` (только devDeps eslint+prettier).
- Смена пароля не поддержана.

### 4.4 DAO (`back/DAO/mongo.js`) — класс, коллекции:
- `catalogue` — `{title, config, price, desc, img, categories[], reviews[]}`
- `users` — `{name, login, password(bcrypt), role, cart[{_id, num}], favorites[], favCategories[]}`
- `orders` — `{cart[{_id, num}], user, date "д.м.гггг", status 0..3}` (статусы:
  0 «На рассмотрении», 1 «Доставляется», 2 «Вручён», 3 «Отменён»)
- Особенности:
  - `getRecommendations`: частотный анализ `favCategories` → топ-8 товаров по сумме
    совпадений категорий.
  - `getItem(itemId, userLogin)`: при авторизованном просмотре дописывает категории
    товара в `favCategories` (срезает до 10).
  - `getFullCartByID`: подменяет документ товара на `catalogue` (поле `item`).
  - Схема (роли, разрешения) не хранится — жёстко в коде.
  - Много мест: find→toArray, replaceOne целиком, N+1 по пользователям.

### 4.5 ImageHandler (`back/fsHandlers/ImageHandler.js`)
- Принимает base64-строку `data:image/jpeg|png;base64,...`, убирает префикс,
  расширение по первому символу (`i`→png, `/`→jpg), имя файла = `Date.now()`+расширение,
  пишет в `PUBLIC_DIR`, возвращает имя; ссылка = `SERVER_URL + "/" + имя`.
---

## 5. Фронтенд

### 5.1 Точка входа и роуты (`src/index.js`, `src/App.js`)
- `index.js`: BrowserRouter > Redux Provider > App. **React.StrictMode ЗАКОММЕНТИРОВАН**.
- `App.js`: при монтировании вызывает `getMe()` → заполняет профиль.
  Роуты:
  - `/` — MainPage, `/cart` — Cart, `/ItemCard/:ItemID` — ItemCard,
  - `/auth` — Auth, `/registration` — Registration,
  - `/users` — Users (только админ), `/catalogue` — Catalogue (модератор),
  - `/orders` — Orders (админ — все, остальные — свои).
- Header: иконки по роли (`admin`→users, `moder`→catalogue), все → orders/auth/cart,
  счётчик корзины.

### 5.2 Redux (`src/store/store.js`)
- Слайсы: `catalogue` (`items[]`), `profile` (`login, name, _id, role, cart[], favs[]`),
  `users` (`usersList[]`), `orders` (`items[]`).
- `ProfileSlice` дополнительно: `addToCart`, `removeItem`, `clearItem`, `makeFav`,
  `unmakeFav` (присутствуют, но НЕ используются — корзина/избранное обновляются
  через `setCart`/`setFavs` из API).
- Ошибки Redux-кода: `clearItem` фильтрует по `item.inCart` (в cart нет такого поля);
  `unmakeFav` фильтрует по `item.id`; `OrdersSlice.removeOrder` сравнивает с `===`
  вместо `!==` — всё это мёртвый/нерабочий код.

### 5.3 API-handlers (`src/APIHandlers/`)
- `Utils.customFetch(href, method, body, navigate)`:
  - `401` → бросает "Not authorized", `403` → "Not enough rights", иначе `res.json()`.
  - При ошибке: если передан `navigate` → редирект на `/auth`, возвращает `null`.
  - В `Utils.js` забыт аргумент `method` в DELETE `clearCart` (передаётся `navigate`
    как 3-й параметр) — де-факто работает только из-за дефолта `method="GET"` → БАГ.
- `catalogueAPI`: getCatalogue, getRecommendations, getItem, updateCatalogue,
  addToCatalogue, deleteFromCatalogue, addReview, generateReport (`?startDate&endDate`).
- `cartAPI`: addToCart/removeOneFromCart (PUT `{_id, toAdd}`), clearCart (DELETE).
- `FavsAPI`: addToFavs/removeFromFavs (PUT `{_id, toAdd}`).
- `OrdersAPI`: getOrdersAll, getMyOrders, addOrder, setOrderStatus (PUT).
  ⚠ `deleteOrder` — DELETE `/orders`, **на сервере такого роута НЕТ** (не используется).
- `UsersAPI`: getUsers, setUserBlocked, setUserRole, getMe.

### 5.4 Компоненты (кратко)
- **MainPage**: Slider (class-компонент, карусель из 5 картинок, бесконечная через
  appendChild), Catalogue (сетка товаров, «+» в корзину/в избранное), About.
- **Catalogue** (модератор): пагинация (5/10/20/50), сортировка price/title asc/desc,
  фильтр по категориям (checkbox) и диапазону цены. «+» → форма ActiveItem.
  - `addItemWithNoSave()`: `dispatch(addToCatalogue({_id: 1, price: 0}))`,
    `setActiveItem(1)` — создание «на лету».
  - **ActiveItem**: форма правки/создания товара, загрузка картинки через FileReader
    (base64), модалка категорий (CategoriesModal), удаление для модера.
- **ItemCard** (`/ItemCard/:ItemID`): карточка с деталями, конфиг, «в корзине N».
  SVG-сердечко (избранное), сворачиваемое описание, отзывы (вход → текст+звёзды 1..5,
  сервер сам проставляет `user` и `date`). Нюанс: `navigate("/login")` при отсутствии
  роли (роута `/login` нет — потенциальный баг).
- **Cart**: только авторизованным (редирект на `/auth`), сумма = `profile.cart` × цены
  из `catalogue.items`; промокод — декоративный (не работает); checkout:
  POST `/orders` + DELETE `/cart` → navigate `/`. Рекомендации — `Recommends`
  (class-компонент, слайдер по favs).
- **Orders**: админ видит все (инлайн-select смены статуса), пользователь — свои;
  у админа кнопка ReportButton.
- **ReportButton + DateRangeModal**: выбор дат → GET `/report` → генерация `.docx`
  (`docx` + `file-saver`): таблица (товар/продано/в корзинах/в избранном/сумма), итоги.
- **Users/User**: список, блокировка/разблокировка, смена роли (admin/moder/user) — для админа.
- **Auth**: вход на `/auth`; logout — сброс слайсов + `Cookies.remove("storeToken")`.
  Нюанс: имя cookie захардкожено, а сервер ставит `process.env.TOKEN_NAME`.
- **Registration**: логин/ФИО/пароль → POST `/registration`, 201 → `/auth`.

### 5.5 Стили
- CSS-модули (`*.module.css`) рядом с компонентами (единый стиль проекта).
- `.pretiierrc`: `semi: false` (не совпадает с eslint: `semi: always` в `.eslintrc.json`).
- `.editorconfig`: отступ 4 пробела, UTF-8, LF (в коде местами смешанные табы).
- Шрифт Roboto есть в `src/Fonts/`, но в CSS нигде не подключён (используется
  системный стек из `src/index.css`).
---

## 6. Зависимости

### Frontend (root `package.json`)
React 18, react-dom 18, react-router-dom 6, redux 5 + @reduxjs/toolkit 2 + react-redux 9,
FontAwesome (svg-core + free icons), `@react-pdf/renderer`, `jspdf`, `jspdf-autotable`,
`pdfkit`, `blob-stream` (⚠ заявлены, но в коде НЕ используются), `docx` + `file-saver`
(реально используются: отчёт), `js-cookie` (logout), `web-vitals`.
DevDeps: eslint 8, eslint-plugin-react, eslint-plugin-jsx-a11y, prettier 3, globals.
Скрипты: `start`, `build`, `test`, `eject`, `lint`, `lint:fix`.

### Backend (`back/package.json`)
express 4, body-parser, cookie-parser, cors, dotenv, jsonwebtoken, bcrypt,
mongodb 6, nodemon (dev). DevDeps: eslint 8 + airbnb + prettier (скриптов нет).

---

## 7. Известные особенности, баги и риски

1. **`.env` закоммичен** (и в `back`, и в `backPG`) + `public/` с картинками в git;
   в `backPG` закоммичены `node_modules`.
2. **Токен и секреты**: `TOKEN_SECRET=topsecret` — учебный хардкод.
3. **`backPG/` — устаревший дубль бэкенда**: без `;`, `console.log(process.env)`,
   отличается от `back`; читать/править нужно только `back/`. README описывает backPG
   как PostgreSQL, но код — тот же Mongo DAO (путаница в документации).
4. **API-адрес захардкожен** (`http://localhost:3001/`) в `Utils.js` и в
   `Auth.jsx`/`Registration.jsx`.
5. **Мёртвый/сломанный код**:
   - `OrdersAPI.deleteOrder` — роута `DELETE /orders` нет.
   - `ProfileSlice`: `clearItem`/`unmakeFav`/`removeItem`/`addToCart` в проде не
     используются; в `clearItem` и `unmakeFav` — неверные поля фильтрации.
   - `OrdersSlice.removeOrder` — баг сравнения (`===` вместо `!==`).
   - `App.test.js` — дефолтный тест CRA («learn react»), упадёт при `npm test`.
   - Библиотеки PDF на фронте не используются.
   - Слайдер «Может заинтересовать» (`Recommends`) использует локальные favs,
     хотя есть API `/recommendations`, который во фронте почти не задействован.
6. **Null-защита**: `ItemCard.jsx` обращается к `item._id` при `item===null` до
   загрузки (возможна ошибка начального рендера); `navigate("/login")` вместо `/auth`.
7. **N+1 / производительность**: `getCatalogue()` для каждого отзыва вызывает
   `getUserByID`; заказы — циклы запросов к БД.
8. **Auth filter**: `req.body.user` кладётся в body (не в req) — работает только
   потому, что `app.use(authFilter)` идёт ПОСЛЕ `bodyParser`; хрупко.
9. **Сервер не отдаёт prod-сборку** фронта.
10. **Даты заказов — строки `д.м.гггг`**; фильтр отчёта `$gte/$lte` по строкам (не ISO).

---

## 8. Роли и функциональность (матрица)

| Возможность | user | moder | admin |
|---|---|---|---|
| Просмотр каталога, карточки, отзывы | ✅ | ✅ | ✅ |
| Корзина, избранное, оформление заказа, свои заказы | ✅ | ✅ | ✅ |
| Редактирование/добавление/удаление товаров, категории | ❌ | ✅ | ❌ |
| Управление пользователями (блок/роль) | ❌ | ❌ | ✅ |
| Все заказы + смена статуса | ❌ | ❌ | ✅ |
| Отчёт по продажам (.docx) | ❌ | ❌ | ✅ |

---

## 9. Глоссарий доменных полей

- Товар: `_id` (ObjectId), `title`, `config`, `price`, `desc`, `img` (URL), `categories: string[]`, `reviews[]`.
- Отзыв: `user` (ObjectId), `text`, `rating` (1-5), `date` (ISO).
- Корзина/заказ: `[{_id, num}]`.
- Пользователь: `name`, `login`, `password`, `role`, `cart`, `favorites` (в БД;
  на фронте поле называется **favs**), `favCategories`, `isBlocked`.
- Заказ: `user` (ObjectId), `cart[{_id, num}]`, `date`, `status (0..3)`.