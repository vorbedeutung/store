const test = require("node:test");
const assert = require("node:assert/strict");

const {
  RecommendationService,
  averageDot,
  buildItemVectorIndex,
  buildPseudoUserVectors,
  buildVectorIndex,
  collectProfileItemIds,
  computePopularityScores,
  cosine,
  rankByCategories,
  rankByMl,
  rankSimilarByCategories,
  rankSimilarByVectors,
} = require("./recommendations.js");

function catalogueItem(id, categories = []) {
  return {_id: id, title: `Item ${id}`, price: 100, img: "", categories};
}

test("ensemble score averages per-seed dot products, not averaged vectors", () => {
  const user = [[1, 0], [0, 1]];
  const item = [[1, 1], [1, 0]];
  assert.equal(averageDot(user, item), 0.5);
  const meanUser = [0.5, 0.5];
  const meanItem = [1, 0.5];
  assert.notEqual(averageDot([meanUser], [meanItem]), averageDot(user, item));
});

test("vector index accepts ensemble vectors and legacy single vectors", () => {
  const index = buildVectorIndex([
    {kind: "user", id: "u1", vectors: [[1, 0], [0, 1]]},
    {kind: "item", id: "i1", vector: [1, 1]},
    {kind: "item", id: "i2"},
  ]);
  assert.equal(index.users.get("u1").length, 2);
  assert.equal(index.items.get("i1").length, 1);
  assert.equal(index.items.has("i2"), false);
});

test("pseudo profile vectors average item vectors per seed", () => {
  const itemIndex = new Map([
    ["i1", [[1, 0], [0, 1]]],
    ["i2", [[0, 1], [1, 0]]],
  ]);
  const pseudo = buildPseudoUserVectors(["i1", "i2", "missing"], itemIndex);
  assert.deepEqual(pseudo, [[0.5, 0.5], [0.5, 0.5]]);
  assert.equal(buildPseudoUserVectors(["missing"], itemIndex), null);
});

test("ML ranking uses ensemble dot products and excludes seen items", () => {
  const catalogue = [catalogueItem("i1"), catalogueItem("i2"), catalogueItem("i3")];
  const index = new Map([
    ["i1", [[10, 0]]],
    ["i2", [[1, 0]]],
    ["i3", [[5, 0]]],
  ]);
  const ranked = rankByMl([[1, 0]], index, catalogue, new Set(["i1"]), 8);
  assert.deepEqual(ranked.map((item) => item._id), ["i3", "i2"]);
});

test("category heuristic ranks preferred categories and returns empty on no match", () => {
  const catalogue = [
    catalogueItem("i1", ["a"]),
    catalogueItem("i2", ["a", "b"]),
    catalogueItem("i3", ["c"]),
  ];
  const ranked = rankByCategories(["a", "b"], catalogue, new Set(), 8);
  assert.deepEqual(ranked.map((item) => item._id), ["i2", "i1"]);
  assert.deepEqual(rankByCategories(["zzz"], catalogue, new Set(), 8), []);
});

test("popularity weights interactions and supports multiple items", () => {
  const scores = computePopularityScores([
    {item: "i1", type: "view", count: 2},
    {item: "i1", type: "order", count: 1},
    {item: "i2", type: "fav", count: 1},
    {item: "i3", type: "unknown", count: 100},
  ]);
  assert.equal(scores.get("i1"), 7);
  assert.equal(scores.get("i2"), 4);
  assert.equal(scores.get("i3"), undefined);
});

test("similarity ranks by cosine and falls back to categories", () => {
  const target = catalogueItem("i1", ["a", "b"]);
  const catalogue = [
    target,
    catalogueItem("i2", ["a", "b"]),
    catalogueItem("i3", ["c"]),
  ];
  const itemVectors = new Map([
    ["i1", [1, 0]],
    ["i2", [1, 0]],
    ["i3", [0, 1]],
  ]);
  assert.equal(cosine([1, 0], [0, 1]), 0);
  const byVectors = rankSimilarByVectors("i1", itemVectors, catalogue, 8);
  assert.deepEqual(byVectors.map((item) => item._id), ["i2", "i3"]);
  const byCategories = rankSimilarByCategories(target, catalogue, 8);
  assert.deepEqual(byCategories.map((item) => item._id), ["i2"]);
});

test("profile item ids include both favorites and favs and cart objects", () => {
  const ids = collectProfileItemIds({
    cart: [{_id: "i1", num: 2}],
    favorites: ["i2"],
    favs: ["i3"],
  });
  assert.deepEqual(new Set(ids), new Set(["i1", "i2", "i3"]));
});

function fakeDao(overrides = {}) {
  return {
    getCatalogueLight: async () => [
      catalogueItem("i1", ["a"]),
      catalogueItem("i2", ["b"]),
      catalogueItem("i3", ["a"]),
    ],
    getUserProfile: async () => null,
    getPurchasedItemIds: async () => [],
    getRecentlyViewedItemIds: async () => [],
    getMlVectorDocs: async () => [
      {kind: "user", id: "u1", vectors: [[10, 0]]},
      {kind: "item", id: "i1", vectors: [[1, 0]]},
      {kind: "item", id: "i2", vectors: [[5, 0]]},
      {kind: "item", id: "i3", vectors: [[0, 1]]},
    ],
    getItemVectorDocs: async () => [
      {id: "i1", vector: [1, 0]},
      {id: "i2", vector: [0, 1]},
    ],
    getInteractionTypeCounts: async () => [
      {item: "i2", type: "order", count: 2},
    ],
    ...overrides,
  };
}

test("service is personalized and excludes cart, favorites and purchased", async () => {
  const dao = fakeDao({
    getUserProfile: async () => ({
      _id: "u1", cart: [{_id: "i2", num: 1}], favorites: [], favs: [],
    }),
    getPurchasedItemIds: async () => ["i3"],
  });
  const service = new RecommendationService(dao);
  const result = await service.getRecommendations("user");
  assert.deepEqual(result.map((item) => item._id), ["i1"]);
});

test("service uses pseudo-profile when user vector is missing", async () => {
  const dao = fakeDao({
    getUserProfile: async () => ({
      _id: "u-new", cart: [{_id: "i2", num: 1}], favorites: ["i1"], favs: [],
    }),
    getMlVectorDocs: async () => [
      {kind: "item", id: "i1", vectors: [[1, 0]]},
      {kind: "item", id: "i2", vectors: [[5, 0]]},
      {kind: "item", id: "i3", vectors: [[3, 0]]},
    ],
  });
  const service = new RecommendationService(dao);
  const result = await service.getRecommendations("new-user");
  assert.deepEqual(result.map((item) => item._id), ["i3"]);
});

test("service falls back to favCategories, popularity and latest without errors", async () => {
  const categoryDao = fakeDao({
    getUserProfile: async () => ({
      _id: "u1", favCategories: ["a"], cart: [], favorites: [], favs: [],
    }),
    getMlVectorDocs: async () => [],
  });
  const categoryResult = await new RecommendationService(categoryDao)
    .getRecommendations("user");
  assert.deepEqual(categoryResult.map((item) => item._id), ["i1", "i3"]);

  const popularDao = fakeDao({
    getMlVectorDocs: async () => [],
    getUserProfile: async () => null,
  });
  const popularResult = await new RecommendationService(popularDao)
    .getRecommendations(undefined);
  assert.deepEqual(popularResult.map((item) => item._id), ["i2", "i1", "i3"]);

  const latestDao = fakeDao({
    getMlVectorDocs: async () => [],
    getInteractionTypeCounts: async () => [],
  });
  const latestResult = await new RecommendationService(latestDao).getPopularItems(2);
  assert.deepEqual(latestResult.map((item) => item._id), ["i1", "i2"]);
});

test("service similar falls back to category overlap when vectors are absent", async () => {
  const service = new RecommendationService(fakeDao({getItemVectorDocs: async () => []}));
  const result = await service.getSimilarItems("i1");
  assert.deepEqual(result.map((item) => item._id), ["i3"]);
  assert.deepEqual(await service.getSimilarItems("missing"), []);
});
