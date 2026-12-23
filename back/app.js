const express = require("express");
const mongo = require("./DAO/mongo.js");
const {saveImageFromBase64} = require("./fsHandlers/ImageHandler.js");
const cookie = require("cookie-parser");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const {authFilter} = require("./filters/authFilter.js");
const {roleFilter} = require("./filters/adminFilter.js");
const bodyParser = require("body-parser");
const bcrypt = require("bcrypt");
const {RecommendationService} = require("./recommendations.js");

require("dotenv").config();

const app = express();
const DAO = new mongo(process.env.DB_URL);
const recommendationService = new RecommendationService(DAO);

app.use(cors({origin: process.env.CLIENT_URL,
  credentials: true}));

app.use(cookie());
app.use(bodyParser.json({limit: "10mb"}));
app.use(express.static(process.env.PUBLIC_DIR));
app.use(authFilter);



app.post("/auth", async(req, res) => {
  const user = await DAO.getUserWithPassword(req.body.login);
  if (!user) {
    res.sendStatus(401);
    return;
  }
  bcrypt
    .compare(req.body.password, user.password)
    .then(hashRes => {
      if (!hashRes) {
        res.sendStatus(401);
      } else if (user.isBlocked) {
        res.sendStatus(403);
      } else {
        res.cookie(process.env.TOKEN_NAME, 
          jwt.sign({
            login: user.login, 
            role: user.role
          },
		
          process.env.TOKEN_SECRET, 
					
          {
            expiresIn: 60 * 60 * 24, 
            algorithm: process.env.TOKEN_ALGORITHM
          }
          ));
        res.json({
          login: user.login,
          _id: user._id,
          name: user.name,
          role: user.role,
          cart: user.cart ?? [],
          favs: user.favorites ?? user.favs ?? [],
          favorites: user.favorites ?? user.favs ?? []
        });
      }
    });
});

app.post("/registration", async (req, res) => {
  const user = await DAO.getUserByLogin(req.body.login);
  if (user) {
    res.sendStatus(401);
    return;
  } else {
    let password = req.body.password;

    password = await bcrypt
      .genSalt(+process.env.PASSWORD_SALT_ROUNDS)
      .then(salt => {
        return bcrypt.hash(password, salt);
      });

    await DAO.registrate({...req.body, password});
    res.sendStatus(201);
    return;
  }
});
app.get("/recommendations", async (req, res) => {
  let login;
  try {
    const token = req.cookies[process.env.TOKEN_NAME];
    const decoded = jwt.verify(token, process.env.TOKEN_SECRET);
    login = decoded.login;
  } catch (e) {
    login = undefined;
  }
  try {
    const recommendations = await recommendationService.getRecommendations(
      login, {limit: req.query.limit}
    );
    res.json(recommendations);
  } catch (err) {
    console.error(err);
    res.status(500).json({message: "Error getting recommendations"});
  }
});
app.get("/popular", async (req, res) => {
  try {
    const popular = await recommendationService.getPopularItems(req.query.limit);
    res.json(popular);
  } catch (err) {
    console.error(err);
    res.status(500).json({message: "Error getting popular items"});
  }
});
app.get("/catalogue", async (req, res) => {
  const catalogue = await DAO.getCatalogue();
  res.json(catalogue);
});

app.get("/catalogue/:itemId/similar", async (req, res) => {
  try {
    const similar = await recommendationService.getSimilarItems(
      req.params.itemId, req.query.limit
    );
    res.json(similar);
  } catch (err) {
    console.error(err);
    res.status(500).json({message: "Error getting similar items"});
  }
});

app.get("/catalogue/:itemId", async (req, res) => {
  // путь публичный, но токен декодируем опционально:
  // по нему getItem обновляет favCategories, а мы пишем событие "view" в журнал
  req.body = req.body || {};
  try {
    const token = req.cookies[process.env.TOKEN_NAME];
    req.body.user = jwt.verify(token, process.env.TOKEN_SECRET);
  } catch (err) {
    // анонимный просмотр — события нет
  }
  const result = await DAO.getItem(req.params.itemId, req.body.user?.login);
  if (req.body.user?.login) {
    await DAO.logInteraction(req.body.user.login, req.params.itemId, "view");
  }
  res.json(result);
});

app.put("/catalogue",  async (req, res) => {
  const editedItem = req.body.item;
  let imgRef = null;
  if (editedItem.img) {
    imgRef = saveImageFromBase64(editedItem.img);
    editedItem.imgRef = process.env.SERVER_URL + "/"+ imgRef;
    delete editedItem.img;
  }

  await DAO.updateCatalogue(editedItem);
  const result = await DAO.getCatalogue();
  res.json(result);
});

app.post("/catalogue", async (req, res) => {
  const newItem = req.body.item;
  let imgRef = null;
  if (newItem.img) {
    imgRef = saveImageFromBase64(newItem.img);
  }

  newItem.imgRef = imgRef && process.env.SERVER_URL + "/"+ imgRef;
  delete newItem.img;

  await DAO.addToCatalogue(newItem);
  const result = await DAO.getCatalogue();
  res.json(result);
});

app.delete("/catalogue", async (req, res) => {
  const itemID = req.body._id;

  await DAO.deleteFromCatalogue(itemID);
  const result = await DAO.getCatalogue();
  res.json(result);
});

app.put("/cart", async (req, res) => {
  const itemID = req.body._id;
  const addMode = req.body.toAdd;
  if (addMode) {
    await DAO.addToCart(req.body.user.login, itemID);
    await DAO.logInteraction(req.body.user.login, itemID, "cart_add");
  } else {
    await DAO.removeOneFromCart(req.body.user.login, itemID);
  }
  const cart = await DAO.getCart(req.body.user.login);
  res.json(cart);
});

app.delete("/cart", async (req, res) => {
  await DAO.clearCart(req.body.user.login);
  const cart = await DAO.getCart(req.body.user.login);
  res.json(cart);
});

app.get("/report", roleFilter("admin"), async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    const reportData = await DAO.generateSalesReport({
      startDate: startDate ? new Date(startDate) : null,
      endDate: endDate ? new Date(endDate) : null
    }); 
    res.json(reportData);
  } catch (error) {
    console.error("Error generating report:", error);
    res.status(500).json({ message: "Error generating report" });
  }
});
  
app.put("/favs", async (req, res) => {
  const itemID = req.body._id;
  const addMode = req.body.toAdd;
  if (addMode) {
    await DAO.addToFavs(req.body.user.login, itemID);
    await DAO.logInteraction(req.body.user.login, itemID, "fav");
  } else {
    await DAO.removeFromFavs(req.body.user.login, itemID);
  }
  const favs = await DAO.getFavs(req.body.user.login);
  res.json(favs);
});

app.get("/users", roleFilter("admin"), async(req, res) => {
  const users = await DAO.getUsers();
  res.json(users);
});

app.put("/users", roleFilter("admin"), async (req, res) => {
  const userID = req.body._id;
  const action = req.body.action;
  switch (action) {
    case "block":{
      const blockMode = req.body.toBlock;
      await DAO.setUserBlocked(userID, blockMode);
      const users = await DAO.getUsers();
      res.json(users);
      break;
    } 
    case "role":{
      const roleToSet = req.body.role;
      if (!["admin", "moder", "user"].includes(roleToSet)) {
        res.sendStatus(406);
        return;
      }
      await DAO.setUserRole(userID, roleToSet);
      const users = await DAO.getUsers();
      res.json(users);
      break;
    }}
});

app.get("/orders/all", roleFilter("admin"), async (req, res) => {
  const orders = await DAO.getOrders();
  for (let i = 0; i < orders.length; i++) {
    const fullUser = await DAO.getUserByID(orders[i].user);
    const fullCart = await DAO.getFullCartByID(orders[i].cart);
    orders[i] = {...orders[i], user: fullUser, cart: fullCart};
  }
  res.json(orders);
});

app.get("/orders/me", async (req, res) => {
  const login = req.body.user.login;
  const orders = await DAO.getOrdersForLogin(login);

  for (let i = 0; i < orders.length; i++) {
    const fullUser = await DAO.getUserByID(orders[i].user);
    const fullCart = await DAO.getFullCartByID(orders[i].cart);
    orders[i] = {...orders[i], user: fullUser, cart: fullCart};
  }

  res.json(orders);
});

app.post("/orders", async (req, res) => {
  const userID = req.body.userID;
  const cart = req.body.cart;

  const date = new Date();

  const day = date.getDate();
  const month = date.getMonth() + 1;
  const year = date.getFullYear();

  const currentDate = `${day}.${month}.${year}`;

  await DAO.addOrder(cart, userID, currentDate);

  for (const cartItem of cart) {
    await DAO.logInteraction(req.body.user.login, cartItem._id, "order");
  }

  const orders = await DAO.getOrders();
  for (let i = 0; i < orders.length; i++) {
    const fullUser = await DAO.getUserByID(orders[i].user);
    const fullCart = await DAO.getFullCartByID(orders[i].cart);
    orders[i] = {...orders[i], user: fullUser, cart: fullCart};
  }

  res.json(orders);
});

app.put("/orders", roleFilter("admin"), async (req, res) => {
  const userID = req.body._id;

  const status = req.body.status;

  if (status < 0 || status > 3) {
    res.status(400);
    return;
  }

  await DAO.setOrderStatus(userID, status);

  const orders = await DAO.getOrders();

  for (let i = 0; i < orders.length; i++) {
    const fullUser = await DAO.getUserByID(orders[i].user);
    const fullCart = await DAO.getFullCartByID(orders[i].cart);
    orders[i] = {...orders[i], user: fullUser, cart: fullCart};
  }
  res.json(orders);
});

app.get("/users/me", async (req, res) => {
  const login = req.body.user.login;
  const user = await DAO.getUserByLogin(login);
  res.json(user);
});
app.post("/catalogue/:itemId/reviews", async (req, res) => {
  try {
    const token = req.cookies[process.env.TOKEN_NAME];
    const decoded = jwt.verify(token, process.env.TOKEN_SECRET);
    const user = await DAO.getUserByLogin(decoded.login);

    const review = {
      user: user._id,
      text: req.body.text,
      rating: req.body.rating,
      date: new Date().toISOString()
    };

    const item = await DAO.addReviewToItem(
      req.params.itemId,
      review
    );
    await DAO.logInteraction(decoded.login, req.params.itemId, "review");
    res.json(item);
  } catch (error) {
    console.error("Error adding review:", error);
    res.status(500).json({ message: "Error adding review" });
  }
});
app.listen(process.env.PORT, () => {
  DAO.connect();
});