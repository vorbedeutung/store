"""
Content-based two-tower модель, переносимая между датасетами и магазином.

В отличие от ID-based TwoTower из train_ncf.py, модель не хранит эмбеддинги
пользователей/товаров по ID. На вход обеих башен подаются текстовые эмбеддинги
(MiniLM): товар — свой вектор, пользователь — среднее векторов товаров из его
истории. За счёт этого модель, обученная на реальных публичных данных, может
применяться к каталогу магазина и к новым пользователям/товарам (cold-start).
"""
from collections import defaultdict
from datetime import datetime, timezone
from uuid import uuid4

import numpy as np
import torch
import torch.nn as nn

from train_external import _top_k
from train_ncf import SEED, TOP_K, ranking_metrics

CONTENT_MODEL_VERSION = "content-two-tower-v1"


class ContentTwoTower(nn.Module):
    def __init__(self, input_dim=384, hidden=128, out_dim=32, dropout=0.1):
        super().__init__()
        self.input_dim = input_dim
        self.hidden = hidden
        self.out_dim = out_dim
        self.dropout = dropout
        self.item_tower = nn.Sequential(
            nn.Linear(input_dim, hidden),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(hidden, out_dim),
        )
        self.user_tower = nn.Sequential(
            nn.Linear(input_dim, hidden),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(hidden, out_dim),
        )

    def encode_items(self, content):
        return self.item_tower(content)

    def encode_users(self, content):
        return self.user_tower(content)

    def forward(self, user_content, item_content):
        return (self.encode_users(user_content) * self.encode_items(item_content)).sum(dim=-1)


def _history_stats(train_pairs, user_index, item_index, content):
    n_users = len(user_index)
    hist_sum = torch.zeros(n_users, content.shape[1], dtype=content.dtype,
                           device=content.device)
    hist_count = torch.zeros(n_users, dtype=torch.float32, device=content.device)
    histories = defaultdict(list)
    pair_weights = {}
    for (user, item), (_ts, weight) in train_pairs.items():
        user_idx = user_index[user]
        item_idx = item_index[item]
        histories[user_idx].append(item_idx)
        pair_weights[(user_idx, item_idx)] = 1.0 + float(np.log1p(weight))
    for user_idx, items in histories.items():
        hist_sum[user_idx] = content[items].sum(dim=0)
        hist_count[user_idx] = float(len(items))
    return histories, pair_weights, hist_sum, hist_count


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


def train_content_model(model, train_pairs, user_index, item_index, content_matrix,
                        known_pairs, epochs, negative_ratio=4, batch_size=512,
                        seed=SEED, device="cpu"):
    if isinstance(content_matrix, np.ndarray):
        content = torch.from_numpy(content_matrix.astype(np.float32)).to(device)
    else:
        content = content_matrix.to(device=device, dtype=torch.float32)
    histories, pair_weights, hist_sum, hist_count = _history_stats(
        train_pairs, user_index, item_index, content
    )
    seen = defaultdict(set)
    for user, item in known_pairs:
        seen[user_index[user]].add(item_index[item])

    usable = {
        user: items for user, items in histories.items()
        if len(items) >= 2
    }
    if not usable:
        raise ValueError("No users with at least two training items")

    n_items = len(item_index)
    rng = np.random.default_rng(seed)
    optimizer = torch.optim.Adam(model.parameters(), lr=3e-3)
    loss_fn = nn.BCEWithLogitsLoss(reduction="none")
    history = []

    for epoch in range(epochs):
        users_list, items_list, labels_list, conf_list = [], [], [], []
        for user, items in usable.items():
            seen_items = seen[user]
            positives = [(item, pair_weights[(user, item)]) for item in items]
            negatives = _sample_negatives(
                rng, n_items, seen_items, len(positives) * negative_ratio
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

            counts = hist_count[batch_users].clamp(min=1.0)
            user_features = hist_sum[batch_users] / counts.unsqueeze(1)
            positive_mask = batch_labels > 0.5
            if positive_mask.any():
                positive_users = batch_users[positive_mask]
                positive_items = batch_items[positive_mask]
                denominators = (hist_count[positive_users] - 1.0).clamp(min=1.0)
                user_features[positive_mask] = (
                    hist_sum[positive_users] - content[positive_items]
                ) / denominators.unsqueeze(1)
            item_features = content[batch_items]

            optimizer.zero_grad()
            weighted = loss_fn(
                model(user_features, item_features), batch_labels
            ) * batch_conf
            loss = weighted.sum() / batch_conf.sum()
            loss.backward()
            optimizer.step()
            total_loss += weighted.detach().sum().item()
            total_weight += batch_conf.sum().item()
        history.append(total_loss / total_weight)
        print(f"epoch {epoch + 1}/{epochs}: loss={history[-1]:.4f}")
    return history


def evaluate_content_model(model, train_pairs, holdout, user_index, item_index,
                           content_matrix, k=TOP_K):
    if not holdout:
        return {name: {"users": 0, "hit_rate": None, "ndcg": None}
                for name in ("model", "popularity", "random")}
    if isinstance(content_matrix, np.ndarray):
        content = torch.from_numpy(content_matrix.astype(np.float32))
    else:
        content = content_matrix.float()
    histories, _weights, hist_sum, hist_count = _history_stats(
        train_pairs, user_index, item_index, content
    )
    seen = defaultdict(set)
    seen_indices_by_user = defaultdict(set)
    popularity = np.zeros(len(item_index), dtype=np.float64)
    for (user, item), (_ts, weight) in train_pairs.items():
        seen[user].add(item)
        seen_indices_by_user[user].add(item_index[item])
        popularity[item_index[item]] += weight

    model.eval()
    with torch.no_grad():
        item_vectors = model.encode_items(content).cpu().numpy()
        mean_content = hist_sum / hist_count.clamp(min=1.0).unsqueeze(1)
        user_vectors = model.encode_users(mean_content).cpu().numpy()

    item_ids = list(item_index.keys())
    all_indices = np.arange(len(item_ids))
    rng = np.random.default_rng(SEED)
    rankings = {name: {} for name in ("model", "popularity", "random")}
    for user in holdout:
        seen_indices = seen_indices_by_user[user]
        scores = item_vectors @ user_vectors[user_index[user]]
        rankings["model"][user] = [item_ids[index] for index in
                                   _top_k(scores, seen_indices)]
        rankings["popularity"][user] = [item_ids[index] for index in
                                        _top_k(popularity, seen_indices)]
        mask = np.ones(len(item_ids), dtype=bool)
        if seen_indices:
            mask[list(seen_indices)] = False
        candidates = all_indices[mask]
        size = min(k, len(candidates))
        rankings["random"][user] = [item_ids[index] for index in
                                    rng.choice(candidates, size=size, replace=False)]
    return {name: ranking_metrics(rows, holdout, k=k) for name, rows in rankings.items()}


def user_tower_document(model, metadata=None):
    layers = []
    for module in model.user_tower:
        if isinstance(module, nn.Linear):
            layers.append({
                "weight": module.weight.detach().cpu().tolist(),
                "bias": module.bias.detach().cpu().tolist(),
            })
    return {
        "model": CONTENT_MODEL_VERSION,
        "type": "content-two-tower",
        "input": "mean of item_vectors over user history",
        "score": "dot",
        "inputDim": model.input_dim,
        "hiddenDim": model.hidden,
        "outDim": model.out_dim,
        "dropout": model.dropout,
        "userTower": layers,
        "metadata": metadata or {},
    }


def export_content_vectors(db, model, item_ids, content_matrix,
                           collection="content_vectors"):
    from bson import ObjectId

    if isinstance(content_matrix, np.ndarray):
        content = torch.from_numpy(content_matrix.astype(np.float32))
    else:
        content = content_matrix.float()
    model.eval()
    with torch.no_grad():
        vectors = model.encode_items(content).cpu().numpy()
    now = datetime.now(timezone.utc)
    docs = []
    for identifier, vector in zip(item_ids, vectors):
        docs.append({
            "kind": "item",
            "id": ObjectId(identifier),
            "model": CONTENT_MODEL_VERSION,
            "score": "dot",
            "dim": int(len(vector)),
            "vector": [float(x) for x in vector],
            "trainedAt": now,
        })
    temporary = db[collection + "_tmp_" + uuid4().hex]
    try:
        temporary.insert_many(docs)
        temporary.create_index([("kind", 1), ("id", 1)], unique=True)
        temporary.rename(collection, dropTarget=True)
    finally:
        temporary.drop()
    return docs
