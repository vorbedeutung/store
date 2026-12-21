// Конвертирует существующую историю магазина (заказы, избранное, корзины)
// в журнал событий interactions для обучения рекомендаций.
// Запуск: node backfill-interactions.js  (из папки back)
// Защита от повторного запуска: если interactions не пуст — выходит.
require("dotenv").config();
const mongo = require("./DAO/mongo.js");

async function main() {
  const DAO = new mongo(process.env.DB_URL);
  await DAO.connect();
  const db = DAO.db;
  const interactions = db.collection("interactions");

  const existing = await interactions.countDocuments({});
  if (existing > 0) {
    console.log(`interactions already has ${existing} docs — skipping backfill`);
    process.exit(0);
  }

  const users = await db.collection("users").find({}).toArray();
  const loginByID = new Map(users.map(u => [u._id.toHexString(), u.login]));
  let count = 0;

  // заказы → order (дата заказа парсится из строки "д.м.гггг")
  const orders = await db.collection("orders").find({}).toArray();
  for (const order of orders) {
    const login = loginByID.get(order.user?.toHexString?.() ?? String(order.user));
    if (!login) {
      continue;
    }
    let createdAt = new Date();
    const parts = String(order.date ?? "").split(".").map(Number);
    if (parts.length === 3 && parts.every(Number.isFinite)) {
      createdAt = new Date(parts[2], parts[1] - 1, parts[0]);
    }
    for (const cartItem of order.cart ?? []) {
      await interactions.insertOne({
        user: order.user,
        item: cartItem._id,
        type: "order",
        createdAt: createdAt
      });
      count++;
    }
  }

  // избранное → fav, корзины → cart_add
  const docs = [];
  for (const user of users) {
    for (const fav of user.favorites ?? []) {
      docs.push({ user: user._id, item: fav, type: "fav", createdAt: new Date() });
    }
    for (const cartItem of user.cart ?? []) {
      docs.push({ user: user._id, item: cartItem._id, type: "cart_add", createdAt: new Date() });
    }
  }
  for (let i = 0; i < docs.length; i += 5000) {
    await interactions.insertMany(docs.slice(i, i + 5000));
  }
  count += docs.length;

  console.log(`Backfilled ${count} interactions from history`);
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
