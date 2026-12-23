"""
Обучение двухбашенной нейросети (two-tower) на журнале событий interactions.

Положительные примеры — пары (пользователь, товар), по которым были события
(view/fav/review/cart_add/order; веса событий задают TYPE_WEIGHTS).
Отрицательные примеры сэмплируются случайно: на каждый позитив NEG_RATIO
пар (пользователь, товар), которых в журнале нет. Функция потерь — бинарная
кросс-энтропия по логитам (BCEWithLogitsLoss).

Каждая «башня» — эмбеддинг + маленький перцептрон; итоговый скор пары —
скалярное произведение векторов двух башен. Такой формат позволяет выгрузить
 векторы в MongoDB и выполнять инференс (скалярное произведение) прямо в
Node-бэкенде, без Python в рантайме.

После обучения:
  * векторы пользователей и товаров пишутся в коллекцию mlvectors;
  * на holdout (последнее событие каждого активного пользователя) считаются
    HitRate@8 и NDCG@8 — для модели и бейзлайнов (популярность, случайный);
    результаты пишутся в ml/metrics.json (материал для пояснительной записки).

Запуск: ml/.venv/Scripts/python.exe ml/train_ncf.py
"""
import argparse
import json
import os
import random
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

import numpy as np
import torch
import torch.nn as nn
from pymongo import MongoClient

ROOT = Path(__file__).resolve().parent.parent

MODEL_VERSION = "two-tower-v1"
EMB_DIM = 32      # размер эмбеддинга на входе башен
HIDDEN = 64       # скрытый слой башен
OUT_DIM = 32      # размер выходного вектора башни
EPOCHS = 15
BATCH_SIZE = 512
NEG_RATIO = 4     # негативов на один позитив
TOP_K = 8         # глубина ранжирования для метрик
SEED = 42

# веса событий: чем «дороже» сигнал, тем важнее вклад в вес пары
TYPE_WEIGHTS = {"view": 1.0, "fav": 2.0, "review": 3.0, "cart_add": 4.0, "order": 5.0}


def load_env():
    """Подтягиваем переменные из back/.env (DB_URL, DB_NAME)."""
    env_file = ROOT / "back" / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())


def load_events(db):
    """События журнала interactions -> [{user, item, weight, ts}]."""
    events = []
    for doc in db.interactions.find({}):
        ts = doc.get("createdAt") or datetime.min
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
        events.append({
            "user": str(doc["user"]),
            "item": str(doc["item"]),
            "weight": TYPE_WEIGHTS.get(doc.get("type"), 1.0),
            "ts": ts,
        })
    return events


def build_pairs(events, catalogue_ids):
    """Пары (user, item) -> (последний ts, суммарный вес). Товары, удалённые
    из каталога, отфильтровываются."""
    pairs = {}
    for e in events:
        if e["item"] not in catalogue_ids:
            continue
        key = (e["user"], e["item"])
        prev = pairs.get(key)
        if prev is None:
            pairs[key] = (e["ts"], e["weight"])
        else:
            pairs[key] = (max(prev[0], e["ts"]), prev[1] + e["weight"])
    return pairs


def split_holdout(pairs):
    """Leave-one-out: последний по времени товар каждого пользователя,
    у которого >= 5 разных товаров, уходит в тест, остальное — в обучение."""
    by_user = defaultdict(list)
    for (user, item), (ts, _weight) in pairs.items():
        by_user[user].append((ts, item))
    train = dict(pairs)
    holdout = {}
    for user, items in by_user.items():
        if len(items) < 5:
            continue
        items.sort(key=lambda x: x[0])
        holdout[user] = items[-1][1]
        del train[(user, items[-1][1])]
    return train, holdout


class TwoTower(nn.Module):
    """Двухбашенная модель: скор пары = скалярное произведение векторов."""

    def __init__(self, n_users, n_items, emb_dim=EMB_DIM, hidden=HIDDEN,
                 out_dim=OUT_DIM):
        super().__init__()
        self.emb_dim = emb_dim
        self.hidden = hidden
        self.out_dim = out_dim
        self.user_embedding = nn.Embedding(n_users, emb_dim)
        self.item_embedding = nn.Embedding(n_items, emb_dim)
        self.user_tower = nn.Sequential(
            nn.Linear(emb_dim, hidden), nn.ReLU(), nn.Linear(hidden, out_dim)
        )
        self.item_tower = nn.Sequential(
            nn.Linear(emb_dim, hidden), nn.ReLU(), nn.Linear(hidden, out_dim)
        )

    def user_vectors(self, users):
        return self.user_tower(self.user_embedding(users))

    def item_vectors(self, items):
        return self.item_tower(self.item_embedding(items))

    def forward(self, users, items):
        return (self.user_vectors(users) * self.item_vectors(items)).sum(dim=1)


def negative_pools(known_pairs, user_index, item_index):
    """Заранее строим допустимые негативы: нет бесконечного rejection sampling.

    Известные тестовые позитивы тоже исключаем из негативов (filtered protocol).
    Пользователь, взаимодействовавший со всем каталогом, негативов не имеет.
    """
    seen = defaultdict(set)
    for user, item in known_pairs:
        seen[user_index[user]].add(item_index[item])
    return {
        index: sorted(set(item_index.values()) - seen[index])
        for index in user_index.values()
    }


def train_model(model, train_pairs, user_index, item_index, device,
                known_pairs=None, epochs=EPOCHS):
    """Негативное сэмплирование пересобирается каждую эпоху."""
    positives = [(user_index[u], item_index[i]) for (u, i) in train_pairs]
    if not positives:
        raise ValueError("No training pairs")
    pools = negative_pools(
        train_pairs if known_pairs is None else known_pairs, user_index, item_index
    )
    rng = np.random.default_rng(SEED)
    optimizer = torch.optim.Adam(model.parameters(), lr=3e-3)
    loss_fn = nn.BCEWithLogitsLoss(reduction="none")
    weights = {
        (user_index[u], item_index[i]): 1.0 + np.log1p(value[1])
        for (u, i), value in train_pairs.items()
    }
    history = []

    for epoch in range(epochs):
        negatives = []
        for user, _ in positives:
            if pools[user]:
                negatives.extend(
                    (user, int(item), 0.0, 1.0)
                    for item in rng.choice(pools[user], size=NEG_RATIO)
                )
        samples = ([(u, i, 1.0, weights[(u, i)]) for u, i in positives] + negatives)
        rng.shuffle(samples)

        model.train()
        total_loss = 0.0
        total_weight = 0.0
        for start in range(0, len(samples), BATCH_SIZE):
            chunk = samples[start:start + BATCH_SIZE]
            users = torch.tensor([s[0] for s in chunk], device=device)
            items = torch.tensor([s[1] for s in chunk], device=device)
            labels = torch.tensor([s[2] for s in chunk], dtype=torch.float32, device=device)
            confidence = torch.tensor([s[3] for s in chunk], dtype=torch.float32, device=device)
            optimizer.zero_grad()
            weighted_loss = loss_fn(model(users, items), labels) * confidence
            loss = weighted_loss.sum() / confidence.sum()
            loss.backward()
            optimizer.step()
            total_loss += weighted_loss.detach().sum().item()
            total_weight += confidence.sum().item()
        history.append(total_loss / total_weight)
        print(f"epoch {epoch + 1}/{epochs}: loss={history[-1]:.4f}")
    return history


def export_vectors(model, n_users, n_items):
    """Ненормированные векторы: dot(u, i) точно воспроизводит forward."""
    model.eval()
    device = next(model.parameters()).device
    with torch.no_grad():
        users = model.user_vectors(torch.arange(n_users, device=device)).cpu().numpy()
        items = model.item_vectors(torch.arange(n_items, device=device)).cpu().numpy()
    if not np.isfinite(users).all() or not np.isfinite(items).all():
        raise ValueError("Non-finite model vectors")
    return users, items


def ranking_metrics(rankings, holdout, k=TOP_K):
    if not holdout:
        return {"users": 0, "hit_rate": None, "ndcg": None}
    hits, gain = 0, 0.0
    for user, target in holdout.items():
        top = list(rankings[user])[:k]
        if target in top:
            hits += 1
            gain += 1.0 / np.log2(top.index(target) + 2)
    return {"users": len(holdout), "hit_rate": hits / len(holdout),
            "ndcg": float(gain / len(holdout))}


def evaluate(model, train_pairs, holdout, user_index, item_index):
    users, items = export_vectors(model, len(user_index), len(item_index))
    seen = defaultdict(set)
    popularity = defaultdict(float)
    for (user, item), (_, weight) in train_pairs.items():
        seen[user].add(item)
        popularity[item] += weight
    rng = np.random.default_rng(SEED)
    rankings = {name: {} for name in ("model", "popularity", "random")}
    for user in holdout:
        candidates = [item for item in item_index if item not in seen[user]]
        scores = items @ users[user_index[user]]
        rankings["model"][user] = sorted(
            candidates, key=lambda item: (-float(scores[item_index[item]]), item)
        )
        rankings["popularity"][user] = sorted(
            candidates, key=lambda item: (-popularity[item], item)
        )
        rankings["random"][user] = rng.permutation(candidates).tolist()
    return {name: ranking_metrics(rows, holdout) for name, rows in rankings.items()}


def publish_vectors(db, model, user_ids, item_ids):
    """Сначала полная временная коллекция, затем атомарная замена mlvectors."""
    from bson import ObjectId

    users, items = export_vectors(model, len(user_ids), len(item_ids))
    now = datetime.now(timezone.utc)
    docs = []
    for kind, ids, vectors in (("user", user_ids, users), ("item", item_ids, items)):
        for identifier, vector in zip(ids, vectors):
            docs.append({"kind": kind, "id": ObjectId(identifier),
                         "model": MODEL_VERSION, "score": "dot",
                         "dim": OUT_DIM, "vector": vector.tolist(), "trainedAt": now})
    temporary = db["mlvectors_tmp_" + uuid4().hex]
    try:
        temporary.insert_many(docs)
        temporary.create_index([("kind", 1), ("id", 1)], unique=True)
        temporary.rename("mlvectors", dropTarget=True)
    finally:
        temporary.drop()


def seed_everything():
    random.seed(SEED)
    np.random.seed(SEED)
    torch.manual_seed(SEED)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--epochs", type=int, default=EPOCHS)
    parser.add_argument("--publish", action="store_true",
                        help="Retrain on all pairs and replace MongoDB mlvectors")
    args = parser.parse_args()
    if args.epochs < 1:
        parser.error("--epochs must be positive")
    load_env()
    seed_everything()
    torch.set_num_threads(min(4, os.cpu_count() or 1))
    with MongoClient(os.environ["DB_URL"], serverSelectionTimeoutMS=5000) as client:
        db = client[os.environ["DB_NAME"]]
        item_ids = sorted(str(item["_id"]) for item in db.catalogue.find({}, {"_id": 1}))
        user_ids_in_db = {str(user["_id"]) for user in db.users.find({}, {"_id": 1})}
        events = [event for event in load_events(db) if event["user"] in user_ids_in_db]
        pairs = build_pairs(events, set(item_ids))
        if not pairs:
            raise ValueError("No valid interactions; nothing to train")
        user_ids = sorted({user for user, _ in pairs})
        user_index = {identifier: index for index, identifier in enumerate(user_ids)}
        item_index = {identifier: index for index, identifier in enumerate(item_ids)}
        train, holdout = split_holdout(pairs)
        model = TwoTower(len(user_ids), len(item_ids))
        history = train_model(model, train, user_index, item_index, "cpu",
                              known_pairs=pairs, epochs=args.epochs)
        report = {
            "model": MODEL_VERSION, "seed": SEED, "epochs": args.epochs,
            "users": len(user_ids), "items": len(item_ids), "pairs": len(pairs),
            "train_pairs": len(train), "test_users": len(holdout), "k": TOP_K,
            "protocol": "per-user last unique item; filtered negatives; full catalogue",
            "limitations": ["Not a global temporal split",
                            "Synthetic data metrics do not establish real-world quality",
                            "Review is interest, not necessarily positive sentiment"],
            "loss": history,
            "metrics": evaluate(model, train, holdout, user_index, item_index),
        }
        destination = ROOT / "ml" / "metrics.json"
        destination.write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(json.dumps(report["metrics"], indent=2))
        print(f"Report: {destination}")
        if args.publish:
            seed_everything()
            production = TwoTower(len(user_ids), len(item_ids))
            train_model(production, pairs, user_index, item_index, "cpu",
                        known_pairs=pairs, epochs=args.epochs)
            publish_vectors(db, production, user_ids, item_ids)
            print("Published full-data model to mlvectors")


if __name__ == "__main__":
    main()
