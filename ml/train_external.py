"""
Бенчмарк ID-based two-tower на реальных публичных датасетах.

Датасеты преобразуются в события формата interactions (см. external_datasets.py),
после чего обучается та же архитектура TwoTower из train_ncf.py, что и для
магазина. Это отдельный эксперимент: полученные ID-эмбеддинги не публикуются
в MongoDB и не переносятся в магазин напрямую.

Запуск:
  ml/.venv/Scripts/python.exe ml/train_external.py --dataset movielens
  ml/.venv/Scripts/python.exe ml/train_external.py --dataset retailrocket
"""
import argparse
import json
import os
from collections import defaultdict
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn

from external_datasets import (
    movielens_events,
    retailrocket_events,
    write_events_jsonl,
)
from train_ncf import (
    MODEL_VERSION,
    NEG_RATIO,
    SEED,
    TOP_K,
    TwoTower,
    build_pairs,
    export_vectors,
    ranking_metrics,
    seed_everything,
    split_holdout,
)

ROOT = Path(__file__).resolve().parent.parent


def train_two_tower(model, train_pairs, user_index, item_index, known_pairs,
                    epochs, negative_ratio=NEG_RATIO, batch_size=1024,
                    seed=SEED, device="cpu"):
    """BCE-обучение с сэмплированием негативов без хранения полных пулов.

    Для каждого позитива сэмплируется negative_ratio негативов среди товаров,
    которых нет в known_pairs пользователя (filtered protocol).
    """
    positives = defaultdict(list)
    for (user, item), (_ts, weight) in train_pairs.items():
        positives[user_index[user]].append(
            (item_index[item], 1.0 + np.log1p(weight))
        )
    if not positives:
        raise ValueError("No training pairs")

    seen = defaultdict(set)
    for user, item in known_pairs:
        seen[user_index[user]].add(item_index[item])

    n_items = len(item_index)
    optimizer = torch.optim.Adam(model.parameters(), lr=3e-3)
    loss_fn = nn.BCEWithLogitsLoss(reduction="none")
    history = []
    rng = np.random.default_rng(seed)

    for epoch in range(epochs):
        users_list, items_list, labels_list, conf_list = [], [], [], []
        for user, user_positives in positives.items():
            for item, confidence in user_positives:
                users_list.append(user)
                items_list.append(item)
                labels_list.append(1.0)
                conf_list.append(confidence)
            seen_items = seen[user]
            available = n_items - len(seen_items)
            if available <= 0:
                continue
            wanted = len(user_positives) * negative_ratio
            negatives = []
            if available <= 1000:
                candidates = [index for index in range(n_items) if index not in seen_items]
                negatives = rng.choice(candidates, size=wanted, replace=True).tolist()
            else:
                while len(negatives) < wanted:
                    draws = rng.integers(0, n_items, size=(wanted - len(negatives)) * 2 + 16)
                    negatives.extend(
                        int(index) for index in draws if int(index) not in seen_items
                    )
                negatives = negatives[:wanted]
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
            optimizer.zero_grad()
            weighted = loss_fn(
                model(users_t[start:stop], items_t[start:stop]),
                labels_t[start:stop],
            ) * conf_t[start:stop]
            loss = weighted.sum() / conf_t[start:stop].sum()
            loss.backward()
            optimizer.step()
            total_loss += weighted.detach().sum().item()
            total_weight += conf_t[start:stop].sum().item()
        history.append(total_loss / total_weight)
        print(f"epoch {epoch + 1}/{epochs}: loss={history[-1]:.4f}")
    return history


def _top_k(scores, seen_indices, k=TOP_K):
    scores = scores.copy()
    if seen_indices:
        scores[list(seen_indices)] = -np.inf
    if len(scores) - len(seen_indices) <= k:
        order = np.argsort(-scores, kind="stable")
        return [int(index) for index in order if index not in seen_indices][:k]
    order = np.argpartition(-scores, k - 1)[:k]
    order = order[np.argsort(-scores[order], kind="stable")]
    return [int(index) for index in order]


def evaluate_external(model, train_pairs, holdout, user_index, item_index):
    users, items = export_vectors(model, len(user_index), len(item_index))
    item_ids = list(item_index.keys())
    seen = defaultdict(set)
    popularity = np.zeros(len(item_ids), dtype=np.float64)
    for (user, item), (_ts, weight) in train_pairs.items():
        seen[user].add(item_index[item])
        popularity[item_index[item]] += weight

    rng = np.random.default_rng(SEED)
    rankings = {name: {} for name in ("model", "popularity", "random")}
    all_indices = np.arange(len(item_ids))
    for user, target in holdout.items():
        seen_indices = seen[user]
        scores = items @ users[user_index[user]]
        rankings["model"][user] = [item_ids[index] for index in
                                   _top_k(scores, seen_indices)]
        rankings["popularity"][user] = [item_ids[index] for index in
                                        _top_k(popularity, seen_indices)]
        mask = np.ones(len(item_ids), dtype=bool)
        if seen_indices:
            mask[list(seen_indices)] = False
        candidates = all_indices[mask]
        size = min(TOP_K, len(candidates))
        rankings["random"][user] = [item_ids[index] for index in
                                    rng.choice(candidates, size=size, replace=False)]
    return {name: ranking_metrics(rows, holdout) for name, rows in rankings.items()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", choices=("movielens", "retailrocket"), required=True)
    parser.add_argument("--epochs", type=int, default=10)
    parser.add_argument("--negative-ratio", type=int, default=NEG_RATIO)
    parser.add_argument("--batch-size", type=int, default=1024)
    parser.add_argument("--embedding-dim", type=int, default=64)
    parser.add_argument("--hidden-dim", type=int, default=128)
    parser.add_argument("--out-dim", type=int, default=64)
    parser.add_argument("--seed", type=int, default=SEED)
    parser.add_argument("--max-users", type=int, default=2000)
    parser.add_argument("--top-items", type=int, default=2000)
    parser.add_argument("--min-user-events", type=int, default=10)
    parser.add_argument("--min-item-events", type=int, default=5)
    parser.add_argument("--export-events", default=None,
                        help="опционально сохранить преобразованные события в JSONL")
    parser.add_argument("--output", default=None)
    args = parser.parse_args()
    if min(args.epochs, args.batch_size, args.negative_ratio,
           args.embedding_dim, args.hidden_dim, args.out_dim) < 1:
        parser.error("numeric hyperparameters must be positive")

    seed_everything()
    torch.set_num_threads(min(4, os.cpu_count() or 1))
    if args.dataset == "movielens":
        events = movielens_events()
        sampling = {"protocol": "all MovieLens small ratings; rating as implicit event"}
    else:
        events = retailrocket_events(
            max_users=args.max_users,
            top_items=args.top_items,
            min_user_events=args.min_user_events,
            min_item_events=args.min_item_events,
            seed=args.seed,
        )
        sampling = {
            "max_users": args.max_users,
            "top_items": args.top_items,
            "min_user_events": args.min_user_events,
            "min_item_events": args.min_item_events,
            "seed": args.seed,
        }
    if args.export_events:
        write_events_jsonl(events, args.export_events)
        print(f"Exported events: {args.export_events}")

    item_ids = sorted({event["item"] for event in events})
    pairs = build_pairs(events, set(item_ids))
    if not pairs:
        raise ValueError("No valid interactions in external dataset")
    user_ids = sorted({user for user, _ in pairs})
    user_index = {identifier: index for index, identifier in enumerate(user_ids)}
    item_index = {identifier: index for index, identifier in enumerate(item_ids)}
    train, holdout = split_holdout(pairs)
    if not holdout:
        raise ValueError("Not enough history for holdout")

    model = TwoTower(
        len(user_ids), len(item_ids),
        emb_dim=args.embedding_dim, hidden=args.hidden_dim, out_dim=args.out_dim,
    )
    history = train_two_tower(
        model, train, user_index, item_index, known_pairs=pairs,
        epochs=args.epochs, negative_ratio=args.negative_ratio,
        batch_size=args.batch_size, seed=args.seed,
    )
    report = {
        "dataset": args.dataset,
        "model": MODEL_VERSION,
        "seed": args.seed,
        "epochs": args.epochs,
        "negative_ratio": args.negative_ratio,
        "batch_size": args.batch_size,
        "embedding_dim": args.embedding_dim,
        "hidden_dim": args.hidden_dim,
        "out_dim": args.out_dim,
        "sampling": sampling,
        "events": len(events),
        "users": len(user_ids),
        "items": len(item_ids),
        "pairs": len(pairs),
        "train_pairs": len(train),
        "test_users": len(holdout),
        "k": TOP_K,
        "protocol": "per-user last unique item; filtered negatives; full item catalogue",
        "limitations": [
            "ID embeddings on public dataset are not transferable to store IDs",
            "MovieLens ratings are explicit feedback converted to implicit events",
            "RetailRocket benchmark uses a deterministic active-user/item subset",
        ],
        "loss": history,
        "metrics": evaluate_external(model, train, holdout, user_index, item_index),
    }
    destination = Path(args.output) if args.output else ROOT / "ml" / f"metrics_{args.dataset}.json"
    destination.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({
        "dataset": args.dataset,
        "events": len(events),
        "users": len(user_ids),
        "items": len(item_ids),
        "pairs": len(pairs),
        "test_users": len(holdout),
        "metrics": report["metrics"],
    }, indent=2))
    print(f"Report: {destination}")


if __name__ == "__main__":
    main()
