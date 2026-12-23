"""
Гибридная two-tower модель: ID-эмбеддинги + MiniLM-контент + категории.

Использует всё, что есть в магазине:
  * пользователь: ID-эмбеддинг + среднее content/category признаков истории;
  * товар: ID-эмбеддинг + MiniLM-вектор + multi-hot категорий.

Для положительной пары целевой товар исключается из средних признаков истории,
чтобы модель не могла «подсмотреть» ответ. Негативы сэмплируются filtered по
всем известным взаимодействиям пользователя.
"""
from collections import defaultdict
from datetime import datetime, timezone
from uuid import uuid4

import numpy as np
import torch
import torch.nn as nn

from train_external import _top_k
from train_ncf import SEED, TOP_K, ranking_metrics

HYBRID_MODEL_VERSION = "hybrid-two-tower-v1"
CATEGORY_ENSEMBLE_MODEL = "category-ensemble-v1"
CATEGORY_VECTORS_COLLECTION = "mlvectors_v2"


def _matrix(value, device="cpu"):
    if value is None:
        return None
    if isinstance(value, np.ndarray):
        return torch.from_numpy(value.astype(np.float32)).to(device)
    return value.to(device=device, dtype=torch.float32)


class HybridTwoTower(nn.Module):
    def __init__(self, n_users, n_items, id_dim=32, content_dim=0,
                 category_dim=0, hidden=128, out_dim=32, dropout=0.1,
                 use_ids=True, use_content=True, use_categories=True):
        super().__init__()
        self.n_users = n_users
        self.n_items = n_items
        self.id_dim = id_dim
        self.content_dim = content_dim
        self.category_dim = category_dim
        self.hidden = hidden
        self.out_dim = out_dim
        self.dropout = dropout
        self.use_ids = use_ids
        self.use_content = use_content and content_dim > 0
        self.use_categories = use_categories and category_dim > 0

        input_dim = (
            (id_dim if self.use_ids else 0)
            + (content_dim if self.use_content else 0)
            + (category_dim if self.use_categories else 0)
        )
        if input_dim == 0:
            raise ValueError("At least one feature group must be enabled")
        self.input_dim = input_dim
        if self.use_ids:
            self.user_embedding = nn.Embedding(n_users, id_dim)
            self.item_embedding = nn.Embedding(n_items, id_dim)
        else:
            self.user_embedding = None
            self.item_embedding = None
        self.user_tower = nn.Sequential(
            nn.Linear(input_dim, hidden),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(hidden, out_dim),
        )
        self.item_tower = nn.Sequential(
            nn.Linear(input_dim, hidden),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(hidden, out_dim),
        )

    def _concat(self, ids, content, categories, embedding):
        parts = []
        if self.use_ids:
            parts.append(embedding(ids))
        if self.use_content:
            parts.append(content)
        if self.use_categories:
            parts.append(categories)
        return torch.cat(parts, dim=1)

    def encode_users(self, user_ids, content=None, categories=None):
        return self.user_tower(
            self._concat(user_ids, content, categories, self.user_embedding)
        )

    def encode_items(self, item_ids, content=None, categories=None):
        return self.item_tower(
            self._concat(item_ids, content, categories, self.item_embedding)
        )

    def forward(self, user_ids, item_ids, user_content=None, user_categories=None,
                item_content=None, item_categories=None):
        users = self.encode_users(user_ids, user_content, user_categories)
        items = self.encode_items(item_ids, item_content, item_categories)
        return (users * items).sum(dim=1)


def _history_stats(train_pairs, user_index, item_index, content, categories):
    n_users = len(user_index)
    content_dim = content.shape[1] if content is not None else 0
    category_dim = categories.shape[1] if categories is not None else 0
    hist_content_sum = torch.zeros(
        n_users, content_dim, dtype=torch.float32,
        device=content.device if content is not None else "cpu",
    )
    hist_cat_sum = torch.zeros(
        n_users, category_dim, dtype=torch.float32,
        device=categories.device if categories is not None else "cpu",
    )
    hist_count = torch.zeros(n_users, dtype=torch.float32)
    histories = defaultdict(list)
    pair_weights = {}
    for (user, item), (_ts, weight) in train_pairs.items():
        user_idx = user_index[user]
        item_idx = item_index[item]
        histories[user_idx].append(item_idx)
        pair_weights[(user_idx, item_idx)] = 1.0 + float(np.log1p(weight))
    for user_idx, items in histories.items():
        index = torch.tensor(items, dtype=torch.long)
        if content is not None:
            hist_content_sum[user_idx] = content[index].sum(dim=0)
        if categories is not None:
            hist_cat_sum[user_idx] = categories[index].sum(dim=0)
        hist_count[user_idx] = float(len(items))
    return histories, pair_weights, hist_content_sum, hist_cat_sum, hist_count


def _sample_negatives(rng, n_items, seen_indices, count):
    available = n_items - len(seen_indices)
    if available <= 0 or count <= 0:
        return []
    wanted = min(count, available) if available <= 1000 else count
    if available <= 1000:
        candidates = [index for index in range(n_items) if index not in seen_indices]
        return rng.choice(candidates, size=wanted, replace=False).tolist()
    negatives = []
    while len(negatives) < wanted:
        draws = rng.integers(0, n_items, size=(wanted - len(negatives)) * 2 + 16)
        negatives.extend(int(index) for index in draws if int(index) not in seen_indices)
    return negatives[:wanted]


def train_hybrid_model(model, train_pairs, user_index, item_index,
                       content_matrix, category_matrix, known_pairs, epochs,
                       negative_ratio=4, batch_size=512, seed=SEED,
                       lr=3e-3, weight_decay=0.0, device="cpu", verbose=True,
                       on_epoch=None):
    content = _matrix(content_matrix, device) if model.use_content else None
    categories = _matrix(category_matrix, device) if model.use_categories else None
    histories, pair_weights, hist_content_sum, hist_cat_sum, hist_count = _history_stats(
        train_pairs, user_index, item_index, content, categories
    )
    seen = defaultdict(set)
    for user, item in known_pairs:
        seen[user_index[user]].add(item_index[item])

    usable = {user: items for user, items in histories.items() if len(items) >= 2}
    if not usable:
        raise ValueError("No users with at least two training items")

    n_items = len(item_index)
    rng = np.random.default_rng(seed)
    optimizer = torch.optim.Adam(
        model.parameters(), lr=lr, weight_decay=weight_decay
    )
    loss_fn = nn.BCEWithLogitsLoss(reduction="none")
    history = []

    for epoch in range(epochs):
        users_list, items_list, labels_list, conf_list = [], [], [], []
        for user, items in usable.items():
            positives = [(item, pair_weights[(user, item)]) for item in items]
            negatives = _sample_negatives(
                rng, n_items, seen[user], len(positives) * negative_ratio
            )
            for item, confidence in positives:
                users_list.append(user)
                items_list.append(item)
                labels_list.append(1.0)
                conf_list.append(confidence)
            users_list.extend([user] * len(negatives))
            items_list.extend(negatives)
            labels_list.extend([0.0] * len(negatives))
            conf_list.extend([1.0] * len(negatives))

        users_np = np.asarray(users_list, dtype=np.int64)
        items_np = np.asarray(items_list, dtype=np.int64)
        labels_np = np.asarray(labels_list, dtype=np.float32)
        conf_np = np.asarray(conf_list, dtype=np.float32)
        permutation = rng.permutation(len(users_np))
        users_t = torch.from_numpy(users_np[permutation]).to(device)
        items_t = torch.from_numpy(items_np[permutation]).to(device)
        labels_t = torch.from_numpy(labels_np[permutation]).to(device)
        conf_t = torch.from_numpy(conf_np[permutation]).to(device)

        model.train()
        total_loss = 0.0
        total_weight = 0.0
        for start in range(0, len(users_t), batch_size):
            stop = start + batch_size
            batch_users = users_t[start:stop]
            batch_items = items_t[start:stop]
            batch_labels = labels_t[start:stop]
            batch_conf = conf_t[start:stop]
            positive_mask = batch_labels > 0.5

            user_ids = batch_users if model.use_ids else None
            item_ids = batch_items if model.use_ids else None
            user_content = user_categories = None
            item_content = item_categories = None
            counts = hist_count[batch_users].clamp(min=1.0)

            if model.use_content:
                user_content = hist_content_sum[batch_users] / counts.unsqueeze(1)
                item_content = content[batch_items]
                if positive_mask.any():
                    positive_users = batch_users[positive_mask]
                    positive_items = batch_items[positive_mask]
                    denominators = (
                        hist_count[positive_users] - 1.0
                    ).clamp(min=1.0)
                    user_content[positive_mask] = (
                        hist_content_sum[positive_users] - content[positive_items]
                    ) / denominators.unsqueeze(1)
            if model.use_categories:
                user_categories = hist_cat_sum[batch_users] / counts.unsqueeze(1)
                item_categories = categories[batch_items]
                if positive_mask.any():
                    positive_users = batch_users[positive_mask]
                    positive_items = batch_items[positive_mask]
                    denominators = (
                        hist_count[positive_users] - 1.0
                    ).clamp(min=1.0)
                    user_categories[positive_mask] = (
                        hist_cat_sum[positive_users] - categories[positive_items]
                    ) / denominators.unsqueeze(1)

            optimizer.zero_grad()
            logits = model(
                user_ids, item_ids, user_content, user_categories,
                item_content, item_categories,
            )
            weighted = loss_fn(logits, batch_labels) * batch_conf
            loss = weighted.sum() / batch_conf.sum()
            loss.backward()
            optimizer.step()
            total_loss += weighted.detach().sum().item()
            total_weight += batch_conf.sum().item()
        history.append(total_loss / total_weight)
        if verbose:
            print(f"epoch {epoch + 1}/{epochs}: loss={history[-1]:.4f}")
        if on_epoch is not None:
            on_epoch(epoch + 1, model, history)
    return history


def encode_model_vectors(model, train_pairs, user_index, item_index,
                         content_matrix, category_matrix):
    content = _matrix(content_matrix) if model.use_content else None
    categories = _matrix(category_matrix) if model.use_categories else None
    _histories, _pair_weights, hist_content_sum, hist_cat_sum, hist_count = _history_stats(
        train_pairs, user_index, item_index, content, categories
    )
    counts = hist_count.clamp(min=1.0).unsqueeze(1)
    user_ids = torch.arange(len(user_index), dtype=torch.long)
    item_ids = torch.arange(len(item_index), dtype=torch.long)
    user_content = hist_content_sum / counts if model.use_content else None
    user_categories = hist_cat_sum / counts if model.use_categories else None
    model.eval()
    with torch.no_grad():
        user_vectors = model.encode_users(
            user_ids, user_content, user_categories
        ).cpu().numpy()
        item_vectors = model.encode_items(
            item_ids, content, categories
        ).cpu().numpy()
    return user_vectors, item_vectors


_encode_model_vectors = encode_model_vectors


def evaluate_hybrid_ensemble(models, train_pairs, holdout, user_index, item_index,
                             content_matrix, category_matrix, k=TOP_K,
                             popularity_weight=0.0):
    models = list(models)
    if not models:
        raise ValueError("At least one model is required for evaluation")
    if not holdout:
        return {name: {"users": 0, "hit_rate": None, "ndcg": None}
                for name in ("model", "popularity", "random")}
    seen_indices = defaultdict(set)
    popularity = np.zeros(len(item_index), dtype=np.float64)
    for (user, item), (_ts, weight) in train_pairs.items():
        seen_indices[user_index[user]].add(item_index[item])
        popularity[item_index[item]] += weight

    encoded = [
        encode_model_vectors(model, train_pairs, user_index, item_index,
                             content_matrix, category_matrix)
        for model in models
    ]
    item_ids_list = list(item_index.keys())
    all_indices = np.arange(len(item_ids_list))
    popularity_scores = np.log1p(popularity)
    if popularity_weight and popularity_scores.max() > 0:
        popularity_scores = popularity_scores / popularity_scores.max()
    rng = np.random.default_rng(SEED)
    rankings = {name: {} for name in ("model", "popularity", "random")}
    for user in holdout:
        user_seen = seen_indices[user_index[user]]
        user_idx = user_index[user]
        scores = sum(
            item_vectors @ user_vectors[user_idx]
            for user_vectors, item_vectors in encoded
        ) / len(encoded)
        if popularity_weight:
            scores = scores + popularity_weight * popularity_scores
        rankings["model"][user] = [item_ids_list[index] for index in
                                   _top_k(scores, user_seen)]
        rankings["popularity"][user] = [item_ids_list[index] for index in
                                        _top_k(popularity, user_seen)]
        mask = np.ones(len(item_ids_list), dtype=bool)
        if user_seen:
            mask[list(user_seen)] = False
        candidates = all_indices[mask]
        size = min(k, len(candidates))
        rankings["random"][user] = [item_ids_list[index] for index in
                                    rng.choice(candidates, size=size, replace=False)]
    return {name: ranking_metrics(rows, holdout, k=k) for name, rows in rankings.items()}


def evaluate_hybrid_model(model, train_pairs, holdout, user_index, item_index,
                          content_matrix, category_matrix, k=TOP_K,
                          popularity_weight=0.0):
    return evaluate_hybrid_ensemble(
        [model], train_pairs, holdout, user_index, item_index,
        content_matrix, category_matrix, k=k,
        popularity_weight=popularity_weight,
    )


def combine_seed_vectors(encodings):
    """Собирает векторы каждого сида в массивы [seed][сущность][dim]."""
    if not encodings:
        raise ValueError("At least one encoded seed is required")
    users = [user_vectors for user_vectors, _items in encodings]
    items = [item_vectors for _users, item_vectors in encodings]
    return users, items
