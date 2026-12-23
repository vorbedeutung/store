"""
Воспроизводимый набор офлайн-экспериментов для диплома.

Все эксперименты, кроме финального test-замера, оцениваются на validation
(у пользователей с >=5 уникальными товарами скрыты последний и предпоследний
товары; обучение без них; негативы фильтруются только по train-парам).
Результаты накапливаются в ml/metrics_experiments.json и .csv.

Запуск из корня репозитория (нужна MongoDB):
  ml/.venv/Scripts/python.exe ml/run_experiments.py --suite baselines
  ml/.venv/Scripts/python.exe ml/run_experiments.py --suite architectures
  ml/.venv/Scripts/python.exe ml/run_experiments.py --suite hyperparams
  ml/.venv/Scripts/python.exe ml/run_experiments.py --suite confirm
  ml/.venv/Scripts/python.exe ml/run_experiments.py --suite epochs
  ml/.venv/Scripts/python.exe ml/run_experiments.py --suite final
"""
import argparse
import csv
import json
import math
import random
import time
from collections import defaultdict
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn

from hybrid_model import (
    HybridTwoTower,
    evaluate_hybrid_ensemble,
    train_hybrid_model,
)
from train_external import _top_k
from train_hybrid import load_store_data, make_splits
from train_ncf import SEED, TOP_K, ranking_metrics

ROOT = Path(__file__).resolve().parent.parent
ML_DIR = ROOT / "ml"
OUTPUT_JSON = ML_DIR / "metrics_experiments.json"
OUTPUT_CSV = ML_DIR / "metrics_experiments.csv"

ARCH_SEEDS = [1, 42, 2024]
FINAL_SEEDS = [1, 7, 42, 123, 2024]
CHECKPOINTS = [1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120]


class BilinearCategoryModel(nn.Module):
    """score(u, i) = profile(u)^T W category(i); без hidden-слоёв и ID."""

    def __init__(self, category_dim, init_scale=0.5):
        super().__init__()
        self.use_ids = False
        self.use_content = False
        self.use_categories = True
        self.category_dim = category_dim
        self.output_dim = category_dim
        weight = torch.eye(category_dim) * init_scale
        weight = weight + torch.randn(category_dim, category_dim) * 0.05
        self.weight = nn.Parameter(weight)

    def encode_users(self, user_ids, content=None, categories=None):
        return categories

    def encode_items(self, item_ids, content=None, categories=None):
        return categories @ self.weight.T

    def forward(self, user_ids, item_ids, user_content=None, user_categories=None,
                item_content=None, item_categories=None):
        user_vecs = self.encode_users(user_ids, user_content, user_categories)
        item_vecs = self.encode_items(item_ids, item_content, item_categories)
        return (user_vecs * item_vecs).sum(dim=1)


def seed_all(seed):
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)


def load_results():
    if not OUTPUT_JSON.exists():
        return {"results": []}
    return json.loads(OUTPUT_JSON.read_text(encoding="utf-8"))


def save_results(document):
    OUTPUT_JSON.write_text(json.dumps(document, indent=2, ensure_ascii=False),
                           encoding="utf-8")
    rows = document["results"]
    if rows:
        fieldnames = sorted({key for row in rows for key in row.keys()
                             if not isinstance(row.get(key), (dict, list))})
    else:
        fieldnames = []
    metric_fields = []
    for method in ("model", "popularity", "random"):
        for subset in ("all", "synth", "legacy"):
            metric_fields.extend([
                f"{method}_hr_{subset}", f"{method}_ndcg_{subset}",
            ])
    fieldnames = sorted(set(fieldnames) | set(metric_fields))
    with OUTPUT_CSV.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            flat = {key: value for key, value in row.items()
                    if not isinstance(value, (dict, list))}
            metrics = row.get("metrics") or {}
            for method, subsets in metrics.items():
                for subset, values in subsets.items():
                    flat[f"{method}_hr_{subset}"] = values.get("hit_rate")
                    flat[f"{method}_ndcg_{subset}"] = values.get("ndcg")
            writer.writerow({key: flat.get(key) for key in fieldnames})


def upsert(document, row):
    result_id = row["result_id"]
    results = [item for item in document["results"]
               if item.get("result_id") != result_id]
    results.append(row)
    document["results"] = sorted(results, key=lambda item: item["result_id"])
    save_results(document)


def evaluate_subsets(models, config, store, split_data):
    train_pairs, holdout, user_index, item_index = split_data
    synth = {user: item for user, item in holdout.items()
             if store["user_logins"][user].startswith("synth_")}
    legacy = {user: item for user, item in holdout.items()
              if not store["user_logins"][user].startswith("synth_")}
    result = {}
    for subset, users in (("all", holdout), ("synth", synth), ("legacy", legacy)):
        raw = evaluate_hybrid_ensemble(
            models, train_pairs, users, user_index, item_index,
            store["content"], store["categories"],
            popularity_weight=config.get("popularity_weight", 0.0),
        )
        for method, values in raw.items():
            result.setdefault(method, {})[subset] = {
                "users": values.get("users"),
                "hit_rate": values.get("hit_rate"),
                "ndcg": values.get("ndcg"),
            }
    return result


def baseline_rankings(store, train_pairs, holdout, user_index, item_index):
    categories = store["categories"]
    users_n = len(user_index)
    items_n = len(item_index)
    profile = np.zeros((users_n, categories.shape[1]), dtype=np.float64)
    counts = np.zeros(users_n, dtype=np.float64)
    seen = defaultdict(set)
    popularity = np.zeros(items_n, dtype=np.float64)
    for (user, item), (_ts, weight) in train_pairs.items():
        u = user_index[user]
        i = item_index[item]
        profile[u] += categories[i]
        counts[u] += 1.0
        seen[u].add(i)
        popularity[i] += weight
    profile = profile / np.maximum(counts, 1.0)[:, None]
    item_norm = np.linalg.norm(categories, axis=1)
    user_norm = np.linalg.norm(profile, axis=1)
    cosine_items = categories / np.maximum(item_norm, 1e-12)[:, None]
    cosine_users = profile / np.maximum(user_norm, 1e-12)[:, None]
    item_ids = list(item_index.keys())
    all_indices = np.arange(items_n)
    rng = np.random.default_rng(SEED)
    rankings = {
        name: {} for name in
        ("category_mean", "category_cosine", "popularity", "random")
    }
    for user in holdout:
        u = user_index[user]
        scores = {
            "category_mean": profile[u] @ categories.T,
            "category_cosine": cosine_users[u] @ cosine_items.T,
            "popularity": popularity,
        }
        mask = np.ones(items_n, dtype=bool)
        if seen[u]:
            mask[list(seen[u])] = False
        candidates = all_indices[mask]
        size = min(TOP_K, len(candidates))
        random_candidates = rng.choice(candidates, size=size, replace=False)
        rankings["random"][user] = [item_ids[index] for index in random_candidates]
        for name, row in scores.items():
            rankings[name][user] = [item_ids[index] for index in
                                    _top_k(row, seen[u])]
    return rankings


def metrics_by_subset(rankings, holdout, store):
    synth = {user: item for user, item in holdout.items()
             if store["user_logins"][user].startswith("synth_")}
    legacy = {user: item for user, item in holdout.items()
              if not store["user_logins"][user].startswith("synth_")}
    result = {}
    for subset, users in (("all", holdout), ("synth", synth), ("legacy", legacy)):
        result[subset] = ranking_metrics(rankings, users, k=TOP_K)
    return result


def normalize_metrics_for_row(raw_metrics):
    return {
        method: {
            subset: {
                "users": values.get("users"),
                "hit_rate": values.get("hit_rate"),
                "ndcg": values.get("ndcg"),
            }
            for subset, values in subsets.items()
        }
        for method, subsets in raw_metrics.items()
    }


def make_model(config, user_index, item_index, store):
    if config["model_family"] == "bilinear-category":
        return BilinearCategoryModel(
            category_dim=store["categories"].shape[1],
            init_scale=config.get("init_scale", 0.5),
        )
    features = config["features"]
    return HybridTwoTower(
        n_users=len(user_index),
        n_items=len(item_index),
        id_dim=config.get("id_dim", 32),
        content_dim=store["content"].shape[1],
        category_dim=store["categories"].shape[1],
        hidden=config.get("hidden", 128),
        out_dim=config.get("out_dim", 32),
        dropout=config.get("dropout", 0.0),
        use_ids="id" in features,
        use_content="content" in features,
        use_categories="category" in features,
    )


def build_row(result_id, group, name, split, config, models, ensemble_size,
              store, split_data, elapsed_sec, loss_final=None,
              individual_metrics=None):
    train_pairs, holdout, user_index, item_index = split_data
    metrics = evaluate_subsets(models, config, store, split_data)
    row = {
        "result_id": result_id,
        "group": group,
        "name": name,
        "split": split,
        "model_family": config["model_family"],
        "features": ",".join(config.get("features", [])),
        "seeds": ",".join(str(seed) for seed in config.get("seeds", [])),
        "ensemble_size": ensemble_size,
        "epochs": config.get("epochs"),
        "id_dim": config.get("id_dim"),
        "hidden": config.get("hidden"),
        "out_dim": config.get("out_dim"),
        "dropout": config.get("dropout"),
        "lr": config.get("lr"),
        "weight_decay": config.get("weight_decay"),
        "negative_ratio": config.get("negative_ratio"),
        "batch_size": config.get("batch_size"),
        "popularity_weight": config.get("popularity_weight", 0.0),
        "elapsed_sec": round(elapsed_sec, 3),
        "loss_final": loss_final,
        "metrics": normalize_metrics_for_row(metrics),
    }
    if individual_metrics is not None:
        row["individual_metrics"] = individual_metrics
    return row


def train_config_models(config, store, split_data, split_name):
    train_pairs, holdout, user_index, item_index = split_data
    models = []
    losses = []
    seeds = config.get("seeds", [42])
    train_start = time.time()
    for seed in seeds:
        seed_all(seed)
        model = make_model(config, user_index, item_index, store)
        history = train_hybrid_model(
            model, train_pairs, user_index, item_index,
            store["content"], store["categories"], known_pairs=train_pairs,
            epochs=config["epochs"], negative_ratio=config["negative_ratio"],
            batch_size=config["batch_size"], seed=seed, lr=config["lr"],
            weight_decay=config["weight_decay"], verbose=False,
        )
        models.append(model)
        losses.append(history[-1])
    return models, losses, time.time() - train_start


def run_baselines(document, store, splits):
    tf, tv, val, test = splits
    user_index = {user: index for index, user in enumerate(store["user_ids"])}
    item_index = {item: index for index, item in enumerate(store["item_ids"])}
    for split_name, train_pairs, holdout in (
        ("valid", tv, val), ("test", tf, test),
    ):
        rankings = baseline_rankings(
            store, train_pairs, holdout, user_index, item_index
        )
        for name in ("category_mean", "category_cosine", "popularity", "random"):
            subset_results = metrics_by_subset(rankings[name], holdout, store)
            method = "model" if name.startswith("category_") else name
            row = {
                "result_id": f"baseline:{name}:{split_name}",
                "group": "baseline",
                "name": name,
                "split": split_name,
                "model_family": name,
                "epochs": 0,
                "seeds": "",
                "ensemble_size": 0,
                "elapsed_sec": 0.0,
                "metrics": {method: subset_results},
            }
            upsert(document, row)


def run_architectures(document, store, splits):
    tf, tv, val, test = splits
    user_index = {user: index for index, user in enumerate(store["user_ids"])}
    item_index = {item: index for index, item in enumerate(store["item_ids"])}
    split_data = (tv, val, user_index, item_index)
    base = {
        "epochs": 40, "id_dim": 32, "hidden": 128, "out_dim": 32,
        "dropout": 0.0, "lr": 3e-3, "weight_decay": 0.0,
        "negative_ratio": 4, "batch_size": 512, "popularity_weight": 0.0,
        "seeds": ARCH_SEEDS,
    }
    feature_sets = [
        ("id",), ("content",), ("category",), ("id", "content"),
        ("id", "category"), ("content", "category"),
        ("id", "content", "category"),
    ]
    for features in feature_sets:
        config = dict(base, features=list(features), model_family="two-tower")
        models, losses, elapsed = train_config_models(
            config, store, split_data, "valid"
        )
        individual = []
        for seed, model, loss in zip(ARCH_SEEDS, models, losses):
            metrics = evaluate_hybrid_ensemble(
                [model], tv, val, user_index, item_index,
                store["content"], store["categories"],
                popularity_weight=0.0,
            )["model"]
            individual.append({
                "seed": seed, "loss_final": loss,
                "hit_rate": metrics["hit_rate"], "ndcg": metrics["ndcg"],
            })
        row = build_row(
            f"architecture:{'+'.join(features)}:valid", "architecture",
            "+".join(features), "valid", config, models, len(models),
            store, split_data, elapsed, loss_final=float(np.mean(losses)),
            individual_metrics=individual,
        )
        upsert(document, row)

    bilinear_config = {
        "model_family": "bilinear-category", "features": ["category"],
        "seeds": ARCH_SEEDS, "epochs": 40, "id_dim": 0, "hidden": 0,
        "out_dim": 0, "dropout": 0.0, "lr": 3e-3, "weight_decay": 0.0,
        "negative_ratio": 4, "batch_size": 512, "popularity_weight": 0.0,
        "init_scale": 0.5,
    }
    models, losses, elapsed = train_config_models(
        bilinear_config, store, split_data, "valid"
    )
    individual = []
    for seed, model, loss in zip(ARCH_SEEDS, models, losses):
        metrics = evaluate_hybrid_ensemble(
            [model], tv, val, user_index, item_index,
            store["content"], store["categories"],
            popularity_weight=0.0,
        )["model"]
        individual.append({
            "seed": seed, "loss_final": loss,
            "hit_rate": metrics["hit_rate"], "ndcg": metrics["ndcg"],
        })
    row = build_row(
        "architecture:bilinear-category:valid", "architecture",
        "bilinear-category", "valid", bilinear_config, models, len(models),
        store, split_data, elapsed, loss_final=float(np.mean(losses)),
        individual_metrics=individual,
    )
    upsert(document, row)


def hyperparameter_configs():
    base = {
        "model_family": "two-tower", "features": ["category"],
        "seeds": [42], "epochs": 40, "id_dim": 32, "hidden": 128,
        "out_dim": 32, "dropout": 0.0, "lr": 3e-3, "weight_decay": 0.0,
        "negative_ratio": 4, "batch_size": 512, "popularity_weight": 0.0,
    }
    configs = [("baseline", {})]
    for value in (16, 32, 64, 256):
        configs.append((f"hidden={value}", {"hidden": value}))
    for value in (8, 16, 64):
        configs.append((f"out_dim={value}", {"out_dim": value}))
    for value in (0.05, 0.1, 0.2, 0.3):
        configs.append((f"dropout={value}", {"dropout": value}))
    for value in (0.001, 0.005, 0.01):
        configs.append((f"lr={value}", {"lr": value}))
    for value in (1e-5, 1e-4, 1e-3):
        configs.append((f"weight_decay={value}", {"weight_decay": value}))
    for value in (1, 2, 8):
        configs.append((f"negative_ratio={value}", {"negative_ratio": value}))
    for value in (128, 256, 1024):
        configs.append((f"batch_size={value}", {"batch_size": value}))
    return [(name, dict(base, **overrides)) for name, overrides in configs]


def run_hyperparams(document, store, splits):
    tf, tv, val, test = splits
    user_index = {user: index for index, user in enumerate(store["user_ids"])}
    item_index = {item: index for index, item in enumerate(store["item_ids"])}
    split_data = (tv, val, user_index, item_index)
    baseline_model = None
    for name, config in hyperparameter_configs():
        models, losses, elapsed = train_config_models(
            config, store, split_data, "valid"
        )
        row = build_row(
            f"hyperparam:{name}:valid", "hyperparam", name, "valid", config,
            models, len(models), store, split_data, elapsed,
            loss_final=float(np.mean(losses)),
        )
        upsert(document, row)
        if name == "baseline":
            baseline_model = models[0]
            for weight in (0.1, 0.5, 1.0, 1.5, 2.0):
                pop_config = dict(config, popularity_weight=weight)
                pop_row = build_row(
                    f"hyperparam:popularity_weight={weight}:valid",
                    "hyperparam", f"popularity_weight={weight}", "valid",
                    pop_config, models, len(models), store, split_data,
                    elapsed, loss_final=float(np.mean(losses)),
                )
                pop_row["elapsed_sec"] = 0.0
                pop_row["note"] = "post-hoc evaluation of baseline model"
                upsert(document, pop_row)


def run_confirm(document, store, splits):
    tf, tv, val, test = splits
    user_index = {user: index for index, user in enumerate(store["user_ids"])}
    item_index = {item: index for index, item in enumerate(store["item_ids"])}
    split_data = (tv, val, user_index, item_index)
    base = {
        "model_family": "two-tower", "features": ["category"],
        "seeds": FINAL_SEEDS, "epochs": 40, "id_dim": 32, "hidden": 128,
        "out_dim": 32, "dropout": 0.0, "lr": 3e-3, "weight_decay": 0.0,
        "negative_ratio": 4, "batch_size": 512, "popularity_weight": 0.0,
    }
    variants = [
        ("dropout=0.1", {"dropout": 0.1}),
        ("dropout=0.2", {"dropout": 0.2}),
        ("dropout=0.3", {"dropout": 0.3}),
        ("hidden=64,dropout=0.2", {"hidden": 64, "dropout": 0.2}),
    ]
    for name, overrides in variants:
        config = dict(base, **overrides)
        models, losses, elapsed = train_config_models(
            config, store, split_data, "valid"
        )
        row = build_row(
            f"confirm:{name}:valid", "confirm", name, "valid", config,
            models, len(models), store, split_data, elapsed,
            loss_final=float(np.mean(losses)),
        )
        upsert(document, row)


def run_epochs(document, store, splits):
    tf, tv, val, test = splits
    user_index = {user: index for index, user in enumerate(store["user_ids"])}
    item_index = {item: index for index, item in enumerate(store["item_ids"])}
    split_data = (tv, val, user_index, item_index)
    config = {
        "model_family": "two-tower", "features": ["category"],
        "seeds": FINAL_SEEDS, "epochs": 120, "id_dim": 32, "hidden": 128,
        "out_dim": 32, "dropout": 0.0, "lr": 3e-3, "weight_decay": 0.0,
        "negative_ratio": 4, "batch_size": 512, "popularity_weight": 0.0,
    }
    snapshots = {epoch: {} for epoch in CHECKPOINTS}
    losses_by_epoch = {epoch: {} for epoch in CHECKPOINTS}
    timings = {}
    for seed in FINAL_SEEDS:
        seed_all(seed)
        model = make_model(config, user_index, item_index, store)
        local_snapshots = {}

        def on_epoch(epoch, current_model, history, seed=seed,
                     local_snapshots=local_snapshots):
            if epoch in local_snapshots:
                return
            if epoch in CHECKPOINTS:
                local_snapshots[epoch] = {
                    key: value.detach().cpu().clone()
                    for key, value in current_model.state_dict().items()
                }
                losses_by_epoch[epoch][seed] = history[-1]

        started = time.time()
        train_hybrid_model(
            model, tv, user_index, item_index, store["content"],
            store["categories"], known_pairs=tv, epochs=120,
            negative_ratio=4, batch_size=512, seed=seed, lr=3e-3,
            weight_decay=0.0, verbose=False, on_epoch=on_epoch,
        )
        timings[seed] = time.time() - started
        for epoch, state in local_snapshots.items():
            snapshots[epoch][seed] = state

    for epoch in CHECKPOINTS:
        models = []
        for seed in FINAL_SEEDS:
            model = make_model(config, user_index, item_index, store)
            model.load_state_dict(snapshots[epoch][seed])
            model.eval()
            models.append(model)
        metrics = evaluate_subsets(models, config, store, split_data)
        row = {
            "result_id": f"epochs:{epoch}:valid",
            "group": "epochs",
            "name": f"epochs={epoch}",
            "split": "valid",
            "model_family": "two-tower",
            "features": "category",
            "seeds": ",".join(str(seed) for seed in FINAL_SEEDS),
            "ensemble_size": len(models),
            "epochs": epoch,
            "id_dim": 32, "hidden": 128, "out_dim": 32, "dropout": 0.0,
            "lr": 3e-3, "weight_decay": 0.0, "negative_ratio": 4,
            "batch_size": 512, "popularity_weight": 0.0,
            "elapsed_sec": round(float(np.mean(list(timings.values()))), 3),
            "loss_final": float(np.mean(list(losses_by_epoch[epoch].values()))),
            "metrics": metrics,
        }
        upsert(document, row)
        if epoch == 40:
            for size in (1, 2, 3, 5):
                subset_models = models[:size]
                subset_results = evaluate_subsets(
                    subset_models, config, store, split_data
                )
                size_row = {
                    "result_id": f"ensemble_size:{size}:epochs=40:valid",
                    "group": "ensemble_size",
                    "name": f"ensemble_size={size}",
                    "split": "valid",
                    "model_family": "two-tower",
                    "features": "category",
                    "seeds": ",".join(str(seed) for seed in FINAL_SEEDS[:size]),
                    "ensemble_size": size,
                    "epochs": 40,
                    "id_dim": 32, "hidden": 128, "out_dim": 32, "dropout": 0.0,
                    "lr": 3e-3, "weight_decay": 0.0, "negative_ratio": 4,
                    "batch_size": 512, "popularity_weight": 0.0,
                    "elapsed_sec": 0.0,
                    "loss_final": None,
                    "metrics": subset_results,
                }
                upsert(document, size_row)


def run_final(document, store, splits):
    for split_name, filename in (
        ("valid", ML_DIR / "metrics_hybrid_valid.json"),
        ("test", ML_DIR / "metrics_hybrid_test.json"),
    ):
        if not filename.exists():
            continue
        report = json.loads(filename.read_text(encoding="utf-8"))
        row = {
            "result_id": f"final:category-ensemble:{split_name}",
            "group": "final",
            "name": "category-ensemble",
            "split": split_name,
            "model_family": "two-tower",
            "features": ",".join(report.get("features", [])),
            "seeds": ",".join(str(seed) for seed in report.get("seeds", [])),
            "ensemble_size": report.get("ensemble_size"),
            "epochs": report.get("epochs"),
            "id_dim": report.get("id_dim"),
            "hidden": report.get("hidden"),
            "out_dim": report.get("out_dim"),
            "dropout": report.get("dropout"),
            "lr": report.get("lr"),
            "weight_decay": report.get("weight_decay"),
            "negative_ratio": report.get("negative_ratio"),
            "batch_size": report.get("batch_size"),
            "popularity_weight": report.get("popularity_weight", 0.0),
            "elapsed_sec": None,
            "loss_final": None,
            "metrics": {
                "model": {
                    "all": report["metrics_all"]["model"],
                    "synth": (report.get("metrics_synth") or {}).get("model", {}),
                    "legacy": (report.get("metrics_legacy") or {}).get("model", {}),
                },
                "popularity": {
                    "all": report["metrics_all"]["popularity"],
                    "synth": (report.get("metrics_synth") or {}).get("popularity", {}),
                    "legacy": (report.get("metrics_legacy") or {}).get("popularity", {}),
                },
                "random": {
                    "all": report["metrics_all"]["random"],
                    "synth": (report.get("metrics_synth") or {}).get("random", {}),
                    "legacy": (report.get("metrics_legacy") or {}).get("random", {}),
                },
            },
        }
        upsert(document, row)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--suite", required=True,
                        choices=("baselines", "architectures", "hyperparams",
                                 "confirm", "epochs", "final", "all"))
    args = parser.parse_args()
    torch.set_num_threads(min(4, __import__("os").cpu_count() or 1))
    seed_all(SEED)
    document = load_results()
    document.setdefault("meta", {
        "protocol": "leave-one-out last unique item; validation=second last; "
                    "filtered train-only negatives; full catalogue; top-8",
        "dataset": {"items": 150, "users": 1053, "synth_users": 1000,
                    "legacy_users": 53},
        "seeds_arch": ARCH_SEEDS,
        "seeds_final": FINAL_SEEDS,
        "checkpoints": CHECKPOINTS,
    })
    store = load_store_data() if args.suite != "final" else None
    splits = make_splits(store["pairs"]) if store is not None else None
    suites = ("baselines", "architectures", "hyperparams", "confirm",
              "epochs", "final") if args.suite == "all" else (args.suite,)
    for suite in suites:
        started = time.time()
        if suite == "baselines":
            run_baselines(document, store, splits)
        elif suite == "architectures":
            run_architectures(document, store, splits)
        elif suite == "hyperparams":
            run_hyperparams(document, store, splits)
        elif suite == "confirm":
            run_confirm(document, store, splits)
        elif suite == "epochs":
            run_epochs(document, store, splits)
        elif suite == "final":
            run_final(document, store, splits)
        print(f"suite {suite} done in {time.time() - started:.1f}s")
    save_results(document)
    print(f"Saved {len(document['results'])} rows to {OUTPUT_JSON} and {OUTPUT_CSV}")


if __name__ == "__main__":
    main()
