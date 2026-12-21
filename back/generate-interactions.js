// Генерирует синтетических пользователей и их события (view/fav/cart_add/order)
// с аффинностью к категориям — обучающая выборка для нейросетевых рекомендаций.
// Запуск: node generate-interactions.js [количествоПользователей]  (по умолчанию 1000)
// Каждый запуск добавляет НОВЫХ пользователей (логины уникальны по метке времени).
require("dotenv").config();
const bcrypt = require("bcrypt");
const mongo = require("./DAO/mongo.js");

const COUNT = Number(process.argv[2] ?? 1000);
// распределение типов событий: view — основная масса, заказ — редкий
const TYPES = [
  ["view", 0.7],
  ["fav", 0.1],
  ["cart_add", 0.12],
  ["order", 0.08]
];

function pickType() {
  let r = Math.random();
  for (const [type, p] of TYPES) {
    if (r < p) {
      return type;
    }
    r -= p;
  }
  return "view";
}

async function main() {
  const DAO = new mongo(process.env.DB_URL);
  await DAO.connect();
  const db = DAO.db;

  const items = await db.collection("catalogue")
    .find({}, { projection: { categories: 1 } })
    .toArray();
  if (items.length === 0) {
    console.error("catalogue is empty — nothing to generate against");
    process.exit(1);
  }
  const allCategories = [...new Set(items.flatMap(i => i.categories ?? []))];
  const preferredItemsByCategory = new Map();
  for (const category of allCategories) {
    preferredItemsByCategory.set(
      category,
      items.filter(item => (item.categories ?? []).includes(category))
    );
  }

  // один bcrypt-хеш на всех синтетических пользователей (пароль password123)
  const passwordHash = await bcrypt.hash(
    "password123",
    Number(process.env.PASSWORD_SALT_ROUNDS) || 10
  );

  const stamp = Date.now();
  const rnd = n => Math.floor(Math.random() * n);
  const day = 24 * 60 * 60 * 1000;

  const userOps = [];
  const prefsByIndex = [];
  for (let i = 0; i < COUNT; i++) {
    const prefs = [];
    const prefCount = 2 + rnd(2); // 2-3 «любимых» категории
    while (prefs.length < prefCount) {
      const category = allCategories[rnd(allCategories.length)];
      if (!prefs.includes(category)) {
        prefs.push(category);
      }
    }
    prefsByIndex.push(prefs);
    userOps.push({
      insertOne: {
        document: {
          name: `Синтетический Пользователь ${stamp % 100000}_${i}`,
          login: `synth_${stamp}_${i}`,
          password: passwordHash,
          role: "user",
          isBlocked: false,
          favCategories: prefs
        }
      }
    });
  }
  const userResult = await db.collection("users").bulkWrite(userOps);

  const events = [];
  for (let i = 0; i < COUNT; i++) {
    const userId = userResult.insertedIds[i];
    const prefs = prefsByIndex[i];
    const eventCount = 15 + rnd(36); // 15-50 событий на пользователя
    for (let e = 0; e < eventCount; e++) {
      // 75% событий из «любимых» категорий, 25% — случайные товары
      let item;
      if (Math.random() < 0.75) {
        const pool = preferredItemsByCategory.get(prefs[rnd(prefs.length)]);
        item = pool[rnd(pool.length)];
      } else {
        item = items[rnd(items.length)];
      }
      events.push({
        user: userId,
        item: item._id,
        type: pickType(),
        createdAt: new Date(Date.now() - rnd(180) * day - rnd(day))
      });
    }
  }
  const interactions = db.collection("interactions");
  for (let i = 0; i < events.length; i += 5000) {
    await interactions.insertMany(events.slice(i, i + 5000));
  }

  console.log(`Created ${COUNT} synthetic users and ${events.length} interactions`);
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
