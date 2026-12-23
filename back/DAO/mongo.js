const MongoClient = require("mongodb").MongoClient;
const ObjectId = require("mongodb").ObjectId;

module.exports = class DAO {
  url;
  mongoClient;
  db;
  constructor(url) {
    this.url = url;
    this.mongoClient = new MongoClient(this.url);
    this._cache = new Map();
  }
  async connect() {
    this.mongoClient.connect();
    this.db = this.mongoClient.db(process.env.DB_NAME);
  }

  clearRecommendationCache() {
    this._cache.clear();
  }

  async _cached(key, loader) {
    const configuredTtl = Number(process.env.ML_CACHE_TTL_MS);
    const ttl = Number.isFinite(configuredTtl) && configuredTtl > 0
      ? configuredTtl
      : 120000;
    const now = Date.now();
    const cached = this._cache.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
    try {
      const value = await loader();
      this._cache.set(key, {expiresAt: now + ttl, value});
      return value;
    } catch (error) {
      console.error("Recommendation cache loader failed:", error.message);
      const fallback = cached ? cached.value : [];
      this._cache.set(key, {
        expiresAt: now + Math.min(ttl, 10000),
        value: fallback,
      });
      return fallback;
    }
  }

  async getCatalogue() {
    const collection = this.db.collection("catalogue");
    const result = await collection.find({}).sort({ _id: -1 }).toArray();
    for (let index = 0; index < result.length; index++) {
      const reviews = result[index].reviews;
      if (!reviews) {
        continue;
      }
      for (let i = 0; i < reviews.length; i++) {
        reviews[i].user = await this.getUserByID(reviews[i].user);
      }
    }
    return result;
  }

  async getCatalogueLight() {
    return this.db.collection("catalogue")
      .find({}, {projection: {reviews: 0}})
      .sort({_id: -1})
      .toArray();
  }

  async getUserProfile(login) {
    return this.db.collection("users")
      .findOne({login: login}, {projection: {password: 0}});
  }

  async getPurchasedItemIds(userId) {
    if (!userId) {
      return [];
    }
    let id = userId;
    if (typeof userId === "string") {
      if (!ObjectId.isValid(userId)) {
        return [];
      }
      id = new ObjectId(userId);
    }
    const orders = await this.db.collection("orders")
      .find({user: id}, {projection: {cart: 1}})
      .toArray();
    const ids = new Set();
    for (const order of orders) {
      for (const item of order.cart ?? []) {
        if (item?._id !== undefined) {
          ids.add(String(item._id));
        }
      }
    }
    return [...ids];
  }

  async getRecentlyViewedItemIds(userId, limit = 20) {
    if (!userId) {
      return [];
    }
    let id = userId;
    if (typeof userId === "string") {
      if (!ObjectId.isValid(userId)) {
        return [];
      }
      id = new ObjectId(userId);
    }
    const rows = await this.db.collection("interactions")
      .find({user: id, type: "view"}, {projection: {item: 1}})
      .sort({createdAt: -1, _id: -1})
      .limit(limit)
      .toArray();
    return [...new Set(rows
      .filter((row) => row.item !== undefined)
      .map((row) => String(row.item)))];
  }

  async getMlVectorDocs() {
    const collectionName = process.env.ML_VECTORS_COLLECTION || "mlvectors_v2";
    const model = process.env.ML_ACTIVE_MODEL || "category-ensemble-v1";
    return this._cached(`ml:${collectionName}:${model}`, () => this.db
      .collection(collectionName)
      .find({kind: {$in: ["user", "item"]}, model: model})
      .toArray());
  }

  async getItemVectorDocs() {
    return this._cached("item_vectors", () => this.db.collection("item_vectors")
      .find({kind: "item"})
      .toArray());
  }

  async getInteractionTypeCounts() {
    return this._cached("interactions:type-counts", async () => {
      const rows = await this.db.collection("interactions").aggregate([
        {
          $group: {
            _id: {item: "$item", type: "$type"},
            count: {$sum: 1},
          },
        },
      ]).toArray();
      return rows.map((row) => ({
        item: String(row._id.item),
        type: row._id.type,
        count: row.count,
      }));
    });
  }
	
  async getItem(itemId, userLogin) {

    const collection = this.db.collection("catalogue");
    const result = await collection.findOne({ _id: ObjectId.createFromHexString(itemId) });
		
    if (result.reviews) {
      for (let i = 0; i < result.reviews.length; i++) {
        result.reviews[i].user = await this.getUserByID(result.reviews[i].user);
      }
    }
    if (!userLogin) {
      return result;
    }
	
    const userCollection = this.db.collection("users");
    const user = await userCollection.findOne({ login: userLogin });
	
    if (!user) {
      return result;
    }
	
    const itemCategories = result.categories || [];
    const maxQueueLength = 10; 
	
    user.favCategories = user.favCategories || [];
	
    user.favCategories.push(...itemCategories);
	
    if (user.favCategories.length > maxQueueLength) {
      user.favCategories = user.favCategories.slice(-maxQueueLength);
    }
	
    await userCollection.updateOne(
      { login: userLogin },
      { $set: { favCategories: user.favCategories } }
    );
	
    return result;
  }


  // журнал событий для рекомендаций: view / fav / cart_add / order / review.
  // Логирование не должно ломать основной сценарий — ошибки гасим внутри.
  async logInteraction(userLogin, itemID, type) {
    if (!userLogin || !itemID) {
      return;
    }
    try {
      const users = this.db.collection("users");
      const user = await users.findOne({ login: userLogin });
      if (!user) {
        return;
      }
      const itemObjectId = ObjectId.createFromHexString(itemID);
      await this.db.collection("interactions").insertOne({
        user: user._id,
        item: itemObjectId,
        type: type,
        createdAt: new Date()
      });
    } catch (err) {
      console.error("logInteraction failed:", err.message);
    }
  }


  // заказы хранят дату строкой "д.м.гггг", а на вход приходят Date — приводим
  // и те, и другие к числу (UTC-дню) и фильтруем в памяти
  toDayNumber(value) {
    const parts = String(value).split(".").map(Number);
    const date = parts.length === 3
      ? new Date(parts[2], parts[1] - 1, parts[0])
      : new Date(value);
    if (Number.isNaN(date.getTime())) {
      return null;
    }
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  }

  async generateSalesReport({ startDate, endDate } = {}) {
    const catalogue = await this.getCatalogue();
    const users = await this.db.collection("users").find().toArray();

    let orders = await this.db.collection("orders").find().toArray();

    if (startDate || endDate) {
      const startDay = startDate ? this.toDayNumber(startDate) : null;
      const endDay = endDate ? this.toDayNumber(endDate) : null;
      orders = orders.filter((order) => {
        const orderDay = this.toDayNumber(order.date);
        if (orderDay === null) {
          return false;
        }
        if (startDay !== null && orderDay < startDay) {
          return false;
        }
        if (endDay !== null && orderDay > endDay) {
          return false;
        }
        return true;
      });
    }
  
    const report = await Promise.all(catalogue.map(async item => {
      const sold = orders.reduce((acc, order) => {
        const itemInOrder = order.cart.find(i => i._id.equals(item._id));
        return acc + (itemInOrder?.num || 0);
      }, 0);
  
      const inCarts = users.filter(user => 
        (user.cart || []).some(cartItem => cartItem._id.equals(item._id))
      ).length;
  
      const inFavorites = users.filter(user => 
        user.favorites?.some(favId => favId.equals(item._id))
      ).length;
      return {
        title: item.title,
        sold,
        inCarts,
        inFavorites,
        price: item.price
      };
    }));
  
    return report;
  }

  async updateCatalogue(editedItem) {
    const collection = this.db.collection("catalogue");
    const itemToSend = {
      title: editedItem.title,
      config: editedItem.config,
      price: editedItem.price,
      desc: editedItem.desc,
      categories: editedItem.categories,
    };
    if (editedItem.imgRef != undefined) {
      itemToSend.img = editedItem.imgRef;
    }
    const result = await collection.updateOne(
      { _id: ObjectId.createFromHexString(editedItem._id) },
      { $set: itemToSend },
    );
    return result;
  }

  async addToCatalogue(newItem) {
    const collection = this.db.collection("catalogue");
    const result = await collection.insertOne({
      title: newItem.title,
      config: newItem.config,
      price: newItem.price,
      desc: newItem.desc,
      img: newItem.imgRef,
      categories: newItem.categories,
    });
    return result;
  }
  async deleteFromCatalogue(itemID) {
    const id = ObjectId.createFromHexString(itemID);
    const collection = this.db.collection("catalogue");
    const result = await collection.deleteOne({ _id: id });
    return result;
  }

  async getUserWithPassword(login) {
    const collection = this.db.collection("users");
    const result = await collection.findOne({ login: login });
    return result;
  }

  async getCart(login) {
    const collection = this.db.collection("users");
    const user = await collection.findOne({ login: login });
    return user.cart;
  }

  async getFullCartByID(cartWithIDs) {
    const collection = this.db.collection("catalogue");
    for (let i = 0; i < cartWithIDs.length; i++) {
      cartWithIDs[i].item = await collection.findOne({
        _id: cartWithIDs[i]._id,
      });
    }

    return cartWithIDs;
  }
  async getFavs(login) {
    const collection = this.db.collection("users");
    const user = await collection.findOne({ login: login });
    return user.favorites ?? [];
  }
  async getUsers() {
    const collection = this.db.collection("users");
    let users = await collection.find().toArray();

    users = users.map((user) => ({
      login: user.login,
      _id: user._id,
      name: user.name,
      role: user.role,
      isBlocked: user.isBlocked,
    }));
    return users ?? [];
  }
  async getUserByLogin(login) {
    const collection = this.db.collection("users");
    const user = await collection.findOne({ login: login });
    return (
      user && {
        login: user.login,
        _id: user._id,
        name: user.name,
        role: user.role,
        isBlocked: user.isBlocked,
        cart: user.cart,
        favs: user.favorites,
        favCategories: user.favCategories
      }
    );
  }
  async getUserByID(id) {
    const collection = this.db.collection("users");
    const user = await collection.findOne({ _id: id });
    return (
      user && {
        login: user.login,
        _id: user._id,
        name: user.name,
        role: user.role,
        isBlocked: user.isBlocked,
        cart: user.cart,
        favs: user.favorites,
        favCategories: user.favCategories
      }
    );
  }

  async registrate({ name, login, password }) {
    const collection = this.db.collection("users");

    const result = await collection.insertOne({
      name: name,
      login: login,
      password: password,
      role: "user",
      cart: [],
      favs: [],
    });
    return result;
  }

  async setUserBlocked(userID, toBlock) {
    const collection = this.db.collection("users");
    const objID = ObjectId.createFromHexString(userID);
    const result = await collection.updateOne(
      { _id: objID },
      { $set: { isBlocked: toBlock } },
    );
    return result;
  }

  async setUserRole(userID, role) {
    const collection = this.db.collection("users");
    const objID = ObjectId.createFromHexString(userID);
    const result = await collection.updateOne(
      { _id: objID },
      { $set: { role: role } },
    );
    return result;
  }

  async addToCart(userLogin, itemID) {
    const collection = this.db.collection("users");
    const objId = ObjectId.createFromHexString(itemID);

    const user = await collection.findOne({ login: userLogin });

    let itemFound = false;
    user.cart = user.cart.map((item) => {
      if (objId.equals(item._id)) {
        itemFound = true;
        return { _id: item._id, num: item.num + 1 };
      }
      return item;
    });
    if (!itemFound) {
      user.cart.push({ _id: objId, num: 1 });
    }
    const result = await collection.replaceOne({ login: userLogin }, user);
    return result;
  }
  async removeOneFromCart(userLogin, itemID) {
    const collection = this.db.collection("users");
    const objId = ObjectId.createFromHexString(itemID);

    const user = await collection.findOne({ login: userLogin });

    user.cart = user.cart
      .map((item) => {
        if (objId.equals(item._id)) {
          return { _id: item._id, num: item.num - 1 };
        }
        return item;
      })
      .filter((item) => item.num > 0);
    const result = await collection.replaceOne({ login: userLogin }, user);
    return result;
  }

  async clearCart(login) {
    const collection = this.db.collection("users");

    const user = await collection.findOne({ login: login });

    user.cart = [];

    const result = await collection.replaceOne({ login: login }, user);
    return result;
  }
  async addToFavs(userLogin, itemID) {
    const collection = this.db.collection("users");
    const objId = ObjectId.createFromHexString(itemID);

    const user = await collection.findOne({ login: userLogin });
    const favs = user.favorites ?? [];

    let isItemInFavs = false;
    favs.forEach((item) => {
      if (objId.equals(item)) {
        isItemInFavs = true;
      }
    });
    if (!isItemInFavs) {
      favs.push(objId);
    }
    user.favorites = favs;
    const result = await collection.replaceOne({ login: userLogin }, user);
    return result;
  }

  async removeFromFavs(userLogin, itemID) {
    const collection = this.db.collection("users");
    const objId = ObjectId.createFromHexString(itemID);

    const user = await collection.findOne({ login: userLogin });
    const favs = user.favorites ?? [];
    user.favorites = favs.filter((item) => !objId.equals(item));
    const result = await collection.replaceOne({ login: userLogin }, user);
    return result;
  }

  async getOrders() {
    const collection = this.db.collection("orders");
    const orders = collection.find({}).toArray();
    return orders;
  }

  async getOrdersForLogin(login) {
    const collection = this.db.collection("orders");

    const userID = (await this.getUserByLogin(login))._id;

    const orders = collection.find({ user: userID }).toArray();
    return orders;
  }

  async addOrder(cart, userID, date) {
    const collection = this.db.collection("orders");

    const result = await collection.insertOne({
      cart: cart.map((item) => ({
        _id: ObjectId.createFromHexString(item._id),
        num: item.num,
      })),
      user: ObjectId.createFromHexString(userID),
      date: date,
      status: 0,
    });
    return result;
  }

  async setOrderStatus(orderID, status) {
    const collection = this.db.collection("orders");
    const id = ObjectId.createFromHexString(orderID);
    const result = await collection.updateOne(
      { _id: id },
      { $set: { status: status } },
    );
    return result;
  }
  async addReviewToItem(itemId, review) {
    const collection = this.db.collection("catalogue");
    const itemObjectId = ObjectId.createFromHexString(itemId);
		
    await collection.updateOne(
      { _id: itemObjectId },
      { $push: { reviews: review } }
    );
		
    return this.getItem(itemId); // Возвращаем обновленный товар
  }
};
