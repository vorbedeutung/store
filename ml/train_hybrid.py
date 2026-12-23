"""
Обучение и оценка гибридной two-tower модели на данных магазина.

Признаки:
  * id      — обучаемые ID-эмбеддинги пользователя/товара;
  * content — нормализованные MiniLM-векторы из item_vectors;
  * category — multi-hot категории товара из catalogue.

Честная схема выбора гиперпараметров:
  --eval valid: у пользователей с >=5 уникальными товарами скрываются последний
  (test) и предпоследний (valid) товары; обучение идёт без них, метрики — на valid.
  --eval test: обучение на всём, кроме последнего товара (valid входит в train),
  финальные метрики считаются на test.
Негативы при обучении фильтруются только по train-парам: holdout-цели не должны
исключаться из negative sampling. Несколько сидов через --seeds дают ансамбль со
средним скором.

Итоговая конфигурация для store (category-only ансамбль):
  ml/.venv/Scripts/python.exe ml/train_hybrid.py --eval valid --features category --epochs 40 --dropout 0.0 --popularity-weight 0.0 --seeds 1,7,42,123,2024 --quiet
  ml/.venv/Scripts/python.exe ml/train_hybrid.py --eval test --features category --epochs 40 --dropout 0.0 --popularity-weight 0.0 --seeds 1,7,42,123,2024 --quiet
"""
import argparse
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

import numpy as np
import torch
from pymongo import MongoClient

from hybrid_model import (
    CATEGORY_ENSEMBLE_MODEL,
    CATEGORY_VECTORS_COLLECTION,
    HYBRID_MODEL_VERSION,
    HybridTwoTower,
    combine_seed_vectors,
    encode_model_vectors,
    evaluate_hybrid_ensemble,
    evaluate_hybrid_model,
    train_hybrid_model,
)
from train_ncf import (
    SEED,
    build_pairs,
    load_env,
    load_events,
    seed_everything,
    split_holdout,
)

ROOT = Path(__file__).resolve().parent.parent


def load_store_data():
    load_env()
    client = MongoClient(os.environ["DB_URL"], serverSelectionTimeoutMS=5000)
    db = client[os.environ["DB_NAME"]]
    users = list(db.users.find({}, {"_id": 1, "login": 1}))
    user_logins = {str(user["_id"]): str(user.get("login", "")) for user in users}
    user_ids_in_db = set(user_logins)

    catalogue = list(db.catalogue.find({}, {"_id": 1, "categories": 1}))
    item_ids = sorted(str(item["_id"]) for item in catalogue)
    item_categories = {
        str(item["_id"]): list(item.get("categories") or []) for item in catalogue
    }
    vocabulary = sorted({category for categories in item_categories.values()
                         for category in categories})
    category_index = {category: index for index, category in enumerate(vocabulary)}
    category_matrix = np.zeros((len(item_ids), len(vocabulary)), dtype=np.float32)
    for row, item_id in enumerate(item_ids):
        for category in item_categories[item_id]:
            category_matrix[row, category_index[category]] = 1.0

    vector_docs = list(db.item_vectors.find({"kind": "item"}))
    vectors = {str(doc["id"]): doc["vector"] for doc in vector_docs}
    missing_vectors = [item_id for item_id in item_ids if item_id not in vectors]
    if missing_vectors:
        raise ValueError(f"item_vectors missing for {len(missing_vectors)} items")
    content_matrix = np.asarray([vectors[item_id] for item_id in item_ids],
                                dtype=np.float32)

    events = [event for event in load_events(db)
              if event["user"] in user_ids_in_db]
    pairs = build_pairs(events, set(item_ids))
    if not pairs:
        raise ValueError("No valid store interactions")
    user_ids = sorted({user for user, _ in pairs})
    login_by_user = {user: user_logins[user] for user in user_ids}
    client.close()
    return {
        "events": len(events),
        "pairs": pairs,
        "user_ids": user_ids,
        "item_ids": item_ids,
        "content": content_matrix,
        "categories": category_matrix,
        "user_logins": login_by_user,
    }


def make_splits(pairs):
    """Возвращает train_final, train_val, valid_holdout, test_holdout."""
    by_user = {}
    for (user, item), (ts, _weight) in pairs.items():
        by_user.setdefault(user, []).append((ts, item))
    train_final = dict(pairs)
    train_val = dict(pairs)
    valid = {}
    test = {}
    for user, items in by_user.items():
        if len(items) < 5:
            continue
        items.sort(key=lambda row: row[0])
        last = items[-1][1]
        previous = items[-2][1]
        test[user] = last
        valid[user] = previous
        del train_final[(user, last)]
        del train_val[(user, last)]
        del train_val[(user, previous)]
    return train_final, train_val, valid, test


def train_ensemble(store, train_pairs, known_pairs, args, features,
                   content, categories):
    user_index = {identifier: index
                  for index, identifier in enumerate(store["user_ids"])}
    item_index = {identifier: index
                  for index, identifier in enumerate(store["item_ids"])}
    models = []
    histories = []
    for seed in args.seeds_list:
        torch.manual_seed(seed)
        model = HybridTwoTower(
            n_users=len(user_index),
            n_items=len(item_index),
            id_dim=args.id_dim,
            content_dim=content.shape[1],
            category_dim=categories.shape[1],
            hidden=args.hidden,
            out_dim=args.out_dim,
            dropout=args.dropout,
            use_ids="id" in features,
            use_content="content" in features,
            use_categories="category" in features,
        )
        histories.append(train_hybrid_model(
            model, train_pairs, user_index, item_index, content, categories,
            known_pairs=known_pairs, epochs=args.epochs,
            negative_ratio=args.negative_ratio, batch_size=args.batch_size,
            seed=seed, lr=args.lr, weight_decay=args.weight_decay,
            verbose=not args.quiet,
        ))
        models.append(model)
    return models, histories


def run_experiment(store, args, features):
    category_scale = args.category_scale if "category" in features else 1.0
    content_scale = args.content_scale if "content" in features else 1.0
    content = store["content"] * content_scale
    categories = store["categories"] * category_scale

    user_index = {identifier: index
                  for index, identifier in enumerate(store["user_ids"])}
    item_index = {identifier: index
                  for index, identifier in enumerate(store["item_ids"])}
    train_final, train_val, valid_holdout, test_holdout = make_splits(store["pairs"])
    if args.eval == "valid":
        train_pairs = train_val
        holdout = valid_holdout
    else:
        train_pairs = train_final
        holdout = test_holdout
    # Негативы фильтруются только по обучающим взаимодействиям: будущий
    # holdout-товар не должен использоваться даже для исключения из негативов.
    known_pairs = train_pairs

    seeds = args.seeds_list
    models, histories = train_ensemble(
        store, train_pairs, known_pairs, args, features, content, categories
    )
    evaluate = (evaluate_hybrid_model if len(models) == 1
                else evaluate_hybrid_ensemble)
    metrics_all = evaluate(
        models if len(models) > 1 else models[0],
        train_pairs, holdout, user_index, item_index, content, categories,
        popularity_weight=args.popularity_weight,
    )
    synth_holdout = {
        user: item for user, item in holdout.items()
        if store["user_logins"][user].startswith("synth_")
    }
    legacy_holdout = {
        user: item for user, item in holdout.items()
        if not store["user_logins"][user].startswith("synth_")
    }
    metrics_synth = evaluate(
        models if len(models) > 1 else models[0],
        train_pairs, synth_holdout, user_index, item_index,
        content, categories, popularity_weight=args.popularity_weight,
    ) if synth_holdout else None
    metrics_legacy = evaluate(
        models if len(models) > 1 else models[0],
        train_pairs, legacy_holdout, user_index, item_index,
        content, categories, popularity_weight=args.popularity_weight,
    ) if legacy_holdout else None
    return {
        "model": HYBRID_MODEL_VERSION,
        "features": sorted(features),
        "eval": args.eval,
        "seeds": seeds,
        "ensemble_size": len(models),
        "epochs": args.epochs,
        "negative_ratio": args.negative_ratio,
        "batch_size": args.batch_size,
        "lr": args.lr,
        "weight_decay": args.weight_decay,
        "id_dim": args.id_dim,
        "hidden": args.hidden,
        "out_dim": args.out_dim,
        "dropout": args.dropout,
        "popularity_weight": args.popularity_weight,
        "content_scale": args.content_scale,
        "category_scale": args.category_scale,
        "events": store["events"],
        "users": len(user_index),
        "items": len(item_index),
        "pairs": len(store["pairs"]),
        "train_pairs": len(train_pairs),
        "test_users_all": len(holdout),
        "test_users_synth": len(synth_holdout),
        "test_users_legacy": len(legacy_holdout),
        "protocol": "per-user last unique item; filtered negatives; full catalogue",
        "oracle_expected_hr8_reference": None,
        "loss": histories,
        "metrics_all": metrics_all,
        "metrics_synth": metrics_synth,
        "metrics_legacy": metrics_legacy,
    }


def publish_ensemble(store, args, features, collection_name):
    """Обучает ансамбль на всех парах и публикует векторы каждого сида атомарно."""
    from bson import ObjectId

    content = store["content"]
    categories = store["categories"]
    user_index = {identifier: index
                  for index, identifier in enumerate(store["user_ids"])}
    item_index = {identifier: index
                  for index, identifier in enumerate(store["item_ids"])}
    train_pairs = store["pairs"]
    models, histories = train_ensemble(
        store, train_pairs, train_pairs, args, features, content, categories
    )
    encodings = [
        encode_model_vectors(
            model, train_pairs, user_index, item_index, content, categories
        )
        for model in models
    ]
    user_seed_vectors, item_seed_vectors = combine_seed_vectors(encodings)
    now = datetime.now(timezone.utc)
    docs = []
    for kind, identifiers, seed_vectors in (
        ("user", store["user_ids"], user_seed_vectors),
        ("item", store["item_ids"], item_seed_vectors),
    ):
        for index, identifier in enumerate(identifiers):
            vectors = [
                [round(float(value), 6) for value in seed_vectors[seed][index]]
                for seed in range(len(seed_vectors))
            ]
            docs.append({
                "kind": kind,
                "id": ObjectId(identifier),
                "model": CATEGORY_ENSEMBLE_MODEL,
                "version": 1,
                "score": "dot",
                "features": sorted(features),
                "seeds": args.seeds_list,
                "dim": args.out_dim,
                "vectors": vectors,
                "trainedAt": now,
            })

    client = MongoClient(os.environ["DB_URL"], serverSelectionTimeoutMS=5000)
    try:
        db = client[os.environ["DB_NAME"]]
        temporary = db[collection_name + "_tmp_" + uuid4().hex]
        try:
            temporary.insert_many(docs)
            temporary.create_index([("kind", 1), ("id", 1)], unique=True)
            temporary.create_index([("model", 1), ("kind", 1)])
            temporary.rename(collection_name, dropTarget=True)
        finally:
            temporary.drop()
    finally:
        client.close()
    return {
        "published": True,
        "collection": collection_name,
        "model": CATEGORY_ENSEMBLE_MODEL,
        "features": sorted(features),
        "seeds": args.seeds_list,
        "ensemble_size": len(models),
        "epochs": args.epochs,
        "dim": args.out_dim,
        "users": len(store["user_ids"]),
        "items": len(store["item_ids"]),
        "documents": len(docs),
        "loss_final": [round(history[-1], 6) for history in histories],
        "trainedAt": now.isoformat(),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--features", default="id,content,category",
                        help="comma-separated: id,content,category")
    parser.add_argument("--eval", choices=("valid", "test"), default="test")
    parser.add_argument("--epochs", type=int, default=20)
    parser.add_argument("--negative-ratio", type=int, default=4)
    parser.add_argument("--batch-size", type=int, default=512)
    parser.add_argument("--id-dim", type=int, default=32)
    parser.add_argument("--hidden", type=int, default=128)
    parser.add_argument("--out-dim", type=int, default=32)
    parser.add_argument("--dropout", type=float, default=0.1)
    parser.add_argument("--content-scale", type=float, default=1.0)
    parser.add_argument("--category-scale", type=float, default=1.0)
    parser.add_argument("--popularity-weight", type=float, default=0.0)
    parser.add_argument("--lr", type=float, default=3e-3)
    parser.add_argument("--weight-decay", type=float, default=0.0)
    parser.add_argument("--seed", type=int, default=SEED)
    parser.add_argument("--seeds", default=None,
                        help="comma-separated seeds for score-averaging ensemble")
    parser.add_argument("--output", default=None)
    parser.add_argument("--quiet", action="store_true")
    parser.add_argument("--publish", action="store_true",
                        help="Train on all pairs and atomically publish to MongoDB")
    parser.add_argument("--collection", default=CATEGORY_VECTORS_COLLECTION,
                        help="MongoDB collection for published ensemble vectors")
    args = parser.parse_args()
    features = {value.strip() for value in args.features.split(",") if value.strip()}
    allowed = {"id", "content", "category"}
    if not features or not features <= allowed:
        parser.error("features must be a non-empty subset of id,content,category")
    if min(args.epochs, args.negative_ratio, args.batch_size, args.id_dim,
           args.hidden, args.out_dim) < 1:
        parser.error("numeric hyperparameters must be positive")
    if args.seeds:
        try:
            args.seeds_list = [int(value.strip()) for value in args.seeds.split(",")
                               if value.strip()]
        except ValueError:
            parser.error("--seeds must be comma-separated integers")
        if not args.seeds_list:
            parser.error("--seeds must contain at least one seed")
    else:
        args.seeds_list = [args.seed]

    seed_everything()
    torch.set_num_threads(min(4, os.cpu_count() or 1))
    store = load_store_data()
    if args.publish:
        report = publish_ensemble(store, args, features, args.collection)
        print(json.dumps(report, indent=2))
        return
    report = run_experiment(store, args, features)
    destination = Path(args.output) if args.output else (
        ROOT / "ml" / f"metrics_hybrid_{args.eval}.json"
    )
    destination.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({
        "features": report["features"],
        "eval": report["eval"],
        "test_users_all": report["test_users_all"],
        "metrics_all": report["metrics_all"],
        "metrics_synth": report["metrics_synth"],
        "metrics_legacy": report["metrics_legacy"],
    }, indent=2))
    print(f"Report: {destination}")


if __name__ == "__main__":
    main()
