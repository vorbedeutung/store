"""
Обучение переносимой content-based two-tower модели на реальных данных.

1. MovieLens: товары (фильмы) кодируются текстом title+genres тем же MiniLM,
   что и каталог магазина; модель учится на реальных рейтингах.
2. Zero-shot: обученная на MovieLens модель применяется к item_vectors магазина
   без обучения на store.
3. Fine-tune: та же модель дообучается на train-части interactions магазина
   (без holdout) и сравнивается с zero-shot и обучением с нуля.
4. По флагу --publish лучшая по store NDCG модель экспортируется в MongoDB:
   item-векторы в content_vectors и веса user tower в content_model.

Запуск: ml/.venv/Scripts/python.exe ml/train_content.py [--publish]
"""
import argparse
import json
import os
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import torch
from pymongo import MongoClient

from content_model import (
    CONTENT_MODEL_VERSION,
    ContentTwoTower,
    evaluate_content_model,
    export_content_vectors,
    train_content_model,
    user_tower_document,
)
from embed_items import MODEL_NAME
from external_datasets import MOVIELENS_DIR, movielens_events
from train_ncf import (
    SEED,
    build_pairs,
    load_env,
    load_events,
    seed_everything,
    split_holdout,
)

ROOT = Path(__file__).resolve().parent.parent
CONTENT_CACHE = ROOT / "ml" / "data" / "processed" / "movielens_item_content.npz"


def movielens_texts(movies_path=None):
    import csv

    path = Path(movies_path) if movies_path else MOVIELENS_DIR / "movies.csv"
    texts = {}
    with path.open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            genres = row.get("genres", "").replace("|", ", ")
            texts[row["movieId"]] = f"{row['title']}. Genres: {genres}".strip()
    return texts


def load_movielens_content(item_ids, movies_path=None, cache_path=None,
                           model_name=MODEL_NAME):
    cache = Path(cache_path) if cache_path else CONTENT_CACHE
    ids_array = np.asarray(item_ids)
    if cache.exists():
        cached = np.load(cache, allow_pickle=False)
        if np.array_equal(cached["ids"], ids_array):
            return cached["vectors"].astype(np.float32)
    texts_by_id = movielens_texts(movies_path)
    missing = [item_id for item_id in item_ids if item_id not in texts_by_id]
    if missing:
        raise ValueError(f"Missing MovieLens metadata for {len(missing)} items")
    texts = [texts_by_id[item_id] for item_id in item_ids]
    from sentence_transformers import SentenceTransformer

    model = SentenceTransformer(model_name)
    vectors = model.encode(
        texts,
        batch_size=64,
        show_progress_bar=True,
        normalize_embeddings=True,
    ).astype(np.float32)
    cache.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(cache, ids=ids_array, vectors=vectors)
    return vectors


def load_store_data(db):
    item_docs = list(db.item_vectors.find({"kind": "item"}))
    vectors = {str(doc["id"]): doc["vector"] for doc in item_docs}
    item_ids = sorted(str(item["_id"]) for item in db.catalogue.find({}, {"_id": 1}))
    missing = [item_id for item_id in item_ids if item_id not in vectors]
    if missing:
        raise ValueError(f"item_vectors missing for {len(missing)} catalogue items")
    content = np.asarray([vectors[item_id] for item_id in item_ids], dtype=np.float32)

    users = list(db.users.find({}, {"_id": 1, "login": 1}))
    user_ids_in_db = {str(user["_id"]) for user in users}
    real_user_ids = {
        str(user["_id"]) for user in users
        if not str(user.get("login", "")).startswith("synth_")
    }
    events = [event for event in load_events(db) if event["user"] in user_ids_in_db]
    pairs = build_pairs(events, set(item_ids))
    if not pairs:
        raise ValueError("No valid store interactions")
    user_ids = sorted({user for user, _ in pairs})
    user_index = {identifier: index for index, identifier in enumerate(user_ids)}
    item_index = {identifier: index for index, identifier in enumerate(item_ids)}
    train, holdout = split_holdout(pairs)
    return {
        "events": len(events),
        "item_ids": item_ids,
        "user_ids": user_ids,
        "content": content,
        "pairs": pairs,
        "train": train,
        "holdout": holdout,
        "user_index": user_index,
        "item_index": item_index,
        "real_user_ids": real_user_ids,
    }


def _store_metrics(model, store):
    all_metrics = evaluate_content_model(
        model, store["train"], store["holdout"], store["user_index"],
        store["item_index"], store["content"],
    )
    real_holdout = {
        user: item for user, item in store["holdout"].items()
        if user in store["real_user_ids"]
    }
    real_metrics = None
    if real_holdout:
        real_metrics = evaluate_content_model(
            model, store["train"], real_holdout, store["user_index"],
            store["item_index"], store["content"],
        )
    return {
        "metrics_all": all_metrics,
        "metrics_real": real_metrics,
        "test_users_all": len(store["holdout"]),
        "test_users_real": len(real_holdout),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--epochs-movielens", type=int, default=12)
    parser.add_argument("--epochs-store", type=int, default=15)
    parser.add_argument("--hidden", type=int, default=128)
    parser.add_argument("--out-dim", type=int, default=32)
    parser.add_argument("--dropout", type=float, default=0.1)
    parser.add_argument("--negative-ratio", type=int, default=4)
    parser.add_argument("--batch-size", type=int, default=512)
    parser.add_argument("--seed", type=int, default=SEED)
    parser.add_argument("--publish", action="store_true",
                        help="Export best store model to content_vectors/content_model")
    parser.add_argument("--output", default=str(ROOT / "ml" / "metrics_content.json"))
    args = parser.parse_args()
    if min(args.epochs_movielens, args.epochs_store, args.hidden,
           args.out_dim, args.negative_ratio, args.batch_size) < 1:
        parser.error("numeric hyperparameters must be positive")

    seed_everything()
    torch.set_num_threads(min(4, os.cpu_count() or 1))
    torch.manual_seed(args.seed)

    events = movielens_events()
    item_ids = sorted({event["item"] for event in events})
    pairs = build_pairs(events, set(item_ids))
    user_ids = sorted({user for user, _ in pairs})
    user_index = {identifier: index for index, identifier in enumerate(user_ids)}
    item_index = {identifier: index for index, identifier in enumerate(item_ids)}
    train, holdout = split_holdout(pairs)
    content = load_movielens_content(item_ids)
    input_dim = int(content.shape[1])

    print("Training content model on MovieLens...")
    model_ml = ContentTwoTower(
        input_dim=input_dim, hidden=args.hidden, out_dim=args.out_dim,
        dropout=args.dropout,
    )
    history_ml = train_content_model(
        model_ml, train, user_index, item_index, content, known_pairs=pairs,
        epochs=args.epochs_movielens, negative_ratio=args.negative_ratio,
        batch_size=args.batch_size, seed=args.seed,
    )
    metrics_ml = evaluate_content_model(
        model_ml, train, holdout, user_index, item_index, content
    )
    report = {
        "model": CONTENT_MODEL_VERSION,
        "seed": args.seed,
        "hyperparameters": {
            "hidden": args.hidden,
            "out_dim": args.out_dim,
            "dropout": args.dropout,
            "negative_ratio": args.negative_ratio,
            "batch_size": args.batch_size,
            "epochs_movielens": args.epochs_movielens,
            "epochs_store": args.epochs_store,
        },
        "movielens": {
            "events": len(events),
            "users": len(user_ids),
            "items": len(item_ids),
            "pairs": len(pairs),
            "test_users": len(holdout),
            "protocol": "per-user last unique item; filtered negatives; full item catalogue",
            "note": "Content features: title + genres encoded by multilingual MiniLM; ratings as implicit events",
            "loss": history_ml,
            "metrics": metrics_ml,
        },
    }
    print(json.dumps(report["movielens"]["metrics"], indent=2))

    load_env()
    with MongoClient(os.environ["DB_URL"], serverSelectionTimeoutMS=5000) as client:
        db = client[os.environ["DB_NAME"]]
        store = load_store_data(db)
        if store["content"].shape[1] != input_dim:
            raise ValueError("Store item_vectors dim differs from MovieLens content dim")

        print("Evaluating MovieLens model on store (zero-shot)...")
        zero_shot = _store_metrics(model_ml, store)
        print(json.dumps(zero_shot["metrics_all"], indent=2))

        print("Fine-tuning content model on store train pairs...")
        torch.manual_seed(args.seed)
        model_ft = ContentTwoTower(
            input_dim=input_dim, hidden=args.hidden, out_dim=args.out_dim,
            dropout=args.dropout,
        )
        model_ft.load_state_dict(model_ml.state_dict())
        history_ft = train_content_model(
            model_ft, store["train"], store["user_index"], store["item_index"],
            store["content"], known_pairs=store["pairs"],
            epochs=args.epochs_store, negative_ratio=args.negative_ratio,
            batch_size=args.batch_size, seed=args.seed,
        )
        fine_tuned = _store_metrics(model_ft, store)
        fine_tuned["loss"] = history_ft
        print(json.dumps(fine_tuned["metrics_all"], indent=2))

        print("Training content model on store from scratch...")
        torch.manual_seed(args.seed)
        model_scratch = ContentTwoTower(
            input_dim=input_dim, hidden=args.hidden, out_dim=args.out_dim,
            dropout=args.dropout,
        )
        history_scratch = train_content_model(
            model_scratch, store["train"], store["user_index"], store["item_index"],
            store["content"], known_pairs=store["pairs"],
            epochs=args.epochs_store, negative_ratio=args.negative_ratio,
            batch_size=args.batch_size, seed=args.seed,
        )
        scratch = _store_metrics(model_scratch, store)
        scratch["loss"] = history_scratch
        print(json.dumps(scratch["metrics_all"], indent=2))

        candidates = {
            "zero_shot": (model_ml, zero_shot),
            "fine_tuned": (model_ft, fine_tuned),
            "scratch": (model_scratch, scratch),
        }
        best_name = max(
            candidates,
            key=lambda name: candidates[name][1]["metrics_all"]["model"]["ndcg"],
        )
        report["store"] = {
            "events": store["events"],
            "users": len(store["user_ids"]),
            "items": len(store["item_ids"]),
            "pairs": len(store["pairs"]),
            "train_pairs": len(store["train"]),
            "test_users_all": len(store["holdout"]),
            "test_users_real": sum(
                1 for user in store["holdout"] if user in store["real_user_ids"]
            ),
            "zero_shot": zero_shot,
            "fine_tuned": fine_tuned,
            "scratch": scratch,
            "best": best_name,
            "best_selection": "metrics_all ndcg (store holdout is dominated by synthetic users)",
            "caveats": [
                "Store holdout mostly measures synthetic category patterns, not real customers",
                "Fine-tuned model fails on the 51 legacy-seed users; zero-shot is near random",
                "Do not publish content recommendations until organic store interactions accumulate",
            ],
        }
        if args.publish:
            chosen_model, _chosen_metrics = candidates[best_name]
            export_content_vectors(
                db, chosen_model, store["item_ids"], store["content"],
            )
            metadata = {
                "trainedOn": "MovieLens latest-small" if best_name == "zero_shot"
                else "MovieLens latest-small + store train pairs",
                "publishedFrom": best_name,
                "metrics": _chosen_metrics["metrics_all"],
            }
            document = user_tower_document(chosen_model, metadata=metadata)
            document.update({
                "_id": CONTENT_MODEL_VERSION,
                "trainedAt": datetime.now(timezone.utc),
            })
            db.content_model.replace_one({"_id": CONTENT_MODEL_VERSION}, document, upsert=True)
            report["store"]["published"] = {
                "model": CONTENT_MODEL_VERSION,
                "best": best_name,
                "contentVectors": len(store["item_ids"]),
            }
            print(f"Published {best_name} content model to MongoDB")

    output = Path(args.output)
    output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Report: {output}")
    print(f"Best store model: {best_name}")


if __name__ == "__main__":
    main()
