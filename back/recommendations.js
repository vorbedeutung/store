const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 50;
const INTERACTION_WEIGHTS = {
  view: 1,
  favorite: 4,
  fav: 4,
  cart_add: 3,
  order: 5,
  review: 2,
};

function clampLimit(value, fallback = DEFAULT_LIMIT) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback;
  }
  return Math.min(parsed, MAX_LIMIT);
}

function dot(left, right) {
  const length = Math.min(left?.length ?? 0, right?.length ?? 0);
  let score = 0;
  for (let index = 0; index < length; index++) {
    score += Number(left[index]) * Number(right[index]);
  }
  return score;
}

function cosine(left, right) {
  const length = Math.min(left?.length ?? 0, right?.length ?? 0);
  let score = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < length; index++) {
    const leftValue = Number(left[index]);
    const rightValue = Number(right[index]);
    score += leftValue * rightValue;
    leftNorm += leftValue * leftValue;
    rightNorm += rightValue * rightValue;
  }
  if (leftNorm === 0 || rightNorm === 0) {
    return 0;
  }
  return score / Math.sqrt(leftNorm * rightNorm);
}

function averageDot(userVectors, itemVectors) {
  if (!Array.isArray(userVectors) || !Array.isArray(itemVectors)) {
    return null;
  }
  const count = Math.min(userVectors.length, itemVectors.length);
  if (count === 0) {
    return null;
  }
  let total = 0;
  for (let index = 0; index < count; index++) {
    total += dot(userVectors[index], itemVectors[index]);
  }
  const score = total / count;
  return Number.isFinite(score) ? score : null;
}

function normalizeVectors(doc) {
  if (Array.isArray(doc?.vectors)) {
    return doc.vectors.filter((vector) => Array.isArray(vector) && vector.length);
  }
  if (Array.isArray(doc?.vector) && doc.vector.length) {
    return [doc.vector];
  }
  return [];
}

function buildVectorIndex(docs) {
  const users = new Map();
  const items = new Map();
  for (const doc of docs ?? []) {
    if (!doc?.id || !["user", "item"].includes(doc.kind)) {
      continue;
    }
    const vectors = normalizeVectors(doc);
    if (!vectors.length) {
      continue;
    }
    const target = doc.kind === "user" ? users : items;
    target.set(String(doc.id), vectors);
  }
  return { users, items };
}

function buildItemVectorIndex(docs) {
  const items = new Map();
  for (const doc of docs ?? []) {
    const vectors = normalizeVectors(doc);
    if (doc?.id === undefined || !vectors.length) {
      continue;
    }
    items.set(String(doc.id), vectors[0]);
  }
  return items;
}

function buildPseudoUserVectors(profileItemIds, itemIndex) {
  const sums = [];
  let count = 0;
  for (const itemId of new Set((profileItemIds ?? []).map(String))) {
    const vectors = itemIndex.get(itemId);
    if (!Array.isArray(vectors) || !vectors.length) {
      continue;
    }
    if (!sums.length) {
      vectors.forEach((vector) => sums.push(new Array(vector.length).fill(0)));
    }
    const seedCount = Math.min(sums.length, vectors.length);
    for (let seed = 0; seed < seedCount; seed++) {
      const vector = vectors[seed];
      for (let index = 0; index < Math.min(sums[seed].length, vector.length); index++) {
        sums[seed][index] += Number(vector[index]);
      }
    }
    count += 1;
  }
  if (!count) {
    return null;
  }
  return sums.map((vector) => vector.map((value) => value / count));
}

function addId(set, value) {
  if (value === null || value === undefined) {
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry) => addId(set, entry));
    return;
  }
  if (typeof value === "object" && value._id !== undefined) {
    addId(set, value._id);
    return;
  }
  set.add(String(value));
}

function collectProfileItemIds(profile) {
  const ids = new Set();
  addId(ids, profile?.cart);
  addId(ids, profile?.favorites);
  addId(ids, profile?.favs);
  return [...ids];
}

function rankByMl(userVectors, itemIndex, catalogue, excluded, limit) {
  const scored = [];
  for (const item of catalogue) {
    const id = String(item._id);
    if (excluded.has(id)) {
      continue;
    }
    const itemVectors = itemIndex.get(id);
    if (!itemVectors) {
      continue;
    }
    const score = averageDot(userVectors, itemVectors);
    if (score === null) {
      continue;
    }
    scored.push({ item, score });
  }
  scored.sort((left, right) => right.score - left.score);
  return scored.slice(0, limit).map(({ item }) => item);
}

function rankByCategories(categories, catalogue, excluded, limit) {
  const weights = new Map();
  for (const category of categories ?? []) {
    weights.set(category, (weights.get(category) ?? 0) + 1);
  }
  if (!weights.size) {
    return [];
  }
  const scored = [];
  for (const item of catalogue) {
    const id = String(item._id);
    if (excluded.has(id)) {
      continue;
    }
    let score = 0;
    for (const category of item.categories ?? []) {
      score += weights.get(category) ?? 0;
    }
    if (score > 0) {
      scored.push({ item, score });
    }
  }
  scored.sort((left, right) => right.score - left.score);
  return scored.slice(0, limit).map(({ item }) => item);
}

function computePopularityScores(countRows) {
  const scores = new Map();
  for (const row of countRows ?? []) {
    const weight = INTERACTION_WEIGHTS[row.type] ?? 0;
    const count = Number(row.count);
    if (!weight || !Number.isFinite(count) || count <= 0) {
      continue;
    }
    const id = String(row.item);
    scores.set(id, (scores.get(id) ?? 0) + weight * count);
  }
  return scores;
}

function rankByScores(scores, catalogue, excluded, limit, minimum = 0) {
  const scored = [];
  for (const item of catalogue) {
    const id = String(item._id);
    if (excluded.has(id)) {
      continue;
    }
    const score = scores.get(id) ?? 0;
    if (score <= minimum) {
      continue;
    }
    scored.push({ item, score });
  }
  scored.sort((left, right) => right.score - left.score);
  return scored.slice(0, limit).map(({ item }) => item);
}

function rankLatest(catalogue, excluded, limit) {
  return catalogue.filter((item) => !excluded.has(String(item._id))).slice(0, limit);
}

function rankSimilarByVectors(targetId, itemVectors, catalogue, limit) {
  const target = itemVectors.get(String(targetId));
  if (!target) {
    return [];
  }
  const scored = [];
  for (const item of catalogue) {
    const id = String(item._id);
    if (id === String(targetId)) {
      continue;
    }
    const vector = itemVectors.get(id);
    if (!vector) {
      continue;
    }
    const score = cosine(target, vector);
    if (Number.isFinite(score)) {
      scored.push({ item, score });
    }
  }
  scored.sort((left, right) => right.score - left.score);
  return scored.slice(0, limit).map(({ item }) => item);
}

function rankSimilarByCategories(target, catalogue, limit) {
  const targetCategories = new Set(target.categories ?? []);
  if (!targetCategories.size) {
    return [];
  }
  const scored = [];
  for (const item of catalogue) {
    if (String(item._id) === String(target._id)) {
      continue;
    }
    const categories = new Set(item.categories ?? []);
    let intersection = 0;
    for (const category of categories) {
      if (targetCategories.has(category)) {
        intersection += 1;
      }
    }
    if (intersection === 0) {
      continue;
    }
    const union = targetCategories.size + categories.size - intersection;
    scored.push({ item, score: intersection / union });
  }
  scored.sort((left, right) => right.score - left.score);
  return scored.slice(0, limit).map(({ item }) => item);
}

class RecommendationService {
  constructor(dao) {
    this.dao = dao;
  }

  async getRecommendations(login, options = {}) {
    const limit = clampLimit(options.limit);
    const catalogue = await this.dao.getCatalogueLight();
    const excluded = new Set();
    let profile = null;
    if (login) {
      try {
        profile = await this.dao.getUserProfile(login);
      } catch (error) {
        console.error("Failed to load user profile:", error.message);
      }
    }

    if (profile) {
      addId(excluded, profile.cart);
      addId(excluded, profile.favorites);
      addId(excluded, profile.favs);
      try {
        const purchased = await this.dao.getPurchasedItemIds(profile._id);
        addId(excluded, purchased);
      } catch (error) {
        console.error("Failed to load purchased items:", error.message);
      }
      try {
        const viewed = await this.dao.getRecentlyViewedItemIds(profile._id, 20);
        addId(excluded, viewed);
      } catch (error) {
        console.error("Failed to load recent views:", error.message);
      }
    }

    let vectorIndex = { users: new Map(), items: new Map() };
    try {
      vectorIndex = buildVectorIndex(await this.dao.getMlVectorDocs());
    } catch (error) {
      console.error("Failed to load ML vectors:", error.message);
    }

    if (profile && vectorIndex.users.size && vectorIndex.items.size) {
      const userVectors = vectorIndex.users.get(String(profile._id));
      if (userVectors) {
        const ranked = rankByMl(
          userVectors, vectorIndex.items, catalogue, excluded, limit
        );
        if (ranked.length) {
          return ranked;
        }
      }
    }

    const profileItemIds = collectProfileItemIds(profile);
    if (profileItemIds.length && vectorIndex.items.size) {
      const pseudoVectors = buildPseudoUserVectors(
        profileItemIds, vectorIndex.items
      );
      if (pseudoVectors) {
        const ranked = rankByMl(
          pseudoVectors, vectorIndex.items, catalogue, excluded, limit
        );
        if (ranked.length) {
          return ranked;
        }
      }
    }

    if (profile?.favCategories?.length) {
      const ranked = rankByCategories(
        profile.favCategories, catalogue, excluded, limit
      );
      if (ranked.length) {
        return ranked;
      }
    }

    return this.getPopularItems(limit, { catalogue, excluded });
  }

  async getPopularItems(limit = DEFAULT_LIMIT, options = {}) {
    const cappedLimit = clampLimit(limit);
    const catalogue = options.catalogue ?? await this.dao.getCatalogueLight();
    const excluded = options.excluded ?? new Set();
    let rows = [];
    try {
      rows = await this.dao.getInteractionTypeCounts();
    } catch (error) {
      console.error("Failed to load popularity:", error.message);
    }
    const scores = computePopularityScores(rows);
    const ranked = rankByScores(scores, catalogue, excluded, cappedLimit);
    if (!ranked.length) {
      return rankLatest(catalogue, excluded, cappedLimit);
    }
    if (ranked.length >= cappedLimit) {
      return ranked;
    }
    const rankedIds = new Set(ranked.map((item) => String(item._id)));
    const filler = catalogue.filter((item) => {
      const id = String(item._id);
      return !excluded.has(id) && !rankedIds.has(id);
    }).slice(0, cappedLimit - ranked.length);
    return [...ranked, ...filler];
  }

  async getSimilarItems(itemId, limit = DEFAULT_LIMIT) {
    const cappedLimit = clampLimit(limit);
    const catalogue = await this.dao.getCatalogueLight();
    const target = catalogue.find((item) => String(item._id) === String(itemId));
    if (!target) {
      return [];
    }
    let itemVectors = new Map();
    try {
      itemVectors = buildItemVectorIndex(await this.dao.getItemVectorDocs());
    } catch (error) {
      console.error("Failed to load item vectors:", error.message);
    }
    const ranked = rankSimilarByVectors(
      itemId, itemVectors, catalogue, cappedLimit
    );
    return ranked.length ? ranked : rankSimilarByCategories(target, catalogue, cappedLimit);
  }
}

module.exports = {
  DEFAULT_LIMIT,
  MAX_LIMIT,
  INTERACTION_WEIGHTS,
  RecommendationService,
  averageDot,
  buildItemVectorIndex,
  buildPseudoUserVectors,
  buildVectorIndex,
  clampLimit,
  collectProfileItemIds,
  computePopularityScores,
  cosine,
  dot,
  rankByCategories,
  rankByMl,
  rankSimilarByCategories,
  rankSimilarByVectors,
};
