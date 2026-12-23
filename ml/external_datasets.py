"""
Загрузчики публичных датасетов и приведение их к формату журнала interactions.

MovieLens (ratings.csv) и RetailRocket (events.csv) преобразуются в события
вида {user, item, type, weight, ts}. Это позволяет переиспользовать two-tower
пайплайн из train_ncf.py и получить метрики на реальных взаимодействиях.

MovieLens: каждая оценка трактуется как implicit-событие view (стандартный
подход для implicit-бенчмарков); тип события не зависит от значения рейтинга.

RetailRocket: view -> view, addtocart -> cart_add, transaction -> order.
Полный events.csv содержит миллионы пользователей, поэтому для CPU-бенчмарка
поддерживается детерминированная выборка активных пользователей и товаров.
"""
import csv
import json
import random
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from train_ncf import TYPE_WEIGHTS

ROOT = Path(__file__).resolve().parent.parent
MOVIELENS_DIR = ROOT / "ml" / "data" / "ml-latest-small"
RETAILROCKET_DIR = ROOT / "ml" / "data" / "retailrocket"

RETAILROCKET_TYPES = {
    "view": "view",
    "addtocart": "cart_add",
    "transaction": "order",
}


def _event(user, item, event_type, timestamp):
    return {
        "user": str(user),
        "item": str(item),
        "type": event_type,
        "weight": TYPE_WEIGHTS[event_type],
        "ts": timestamp,
    }


def movielens_events(ratings_path=None, min_rating=0.0):
    """ratings.csv -> список событий в формате interactions."""
    path = Path(ratings_path or MOVIELENS_DIR / "ratings.csv")
    events = []
    with path.open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            if float(row["rating"]) < min_rating:
                continue
            timestamp = datetime.fromtimestamp(int(row["timestamp"]), tz=timezone.utc)
            events.append(_event(row["userId"], row["movieId"], "view", timestamp))
    return events


def retailrocket_events(events_path=None, max_users=2000, top_items=2000,
                        min_user_events=10, min_item_events=5, seed=42):
    """events.csv -> выборка событий в формате interactions.

    Полный RetailRocket содержит 1.4 млн пользователей, поэтому для CPU-
    бенчмарка сначала берутся top_items самых популярных товаров (если задано),
    затем пользователи с min_user_events событиями на этих товарах; из них
    детерминированно сэмплируется не более max_users. После этого выборка
    очищается от товаров/пользователей с min_item_events/min_user_events.
    """
    path = Path(events_path or RETAILROCKET_DIR / "events.csv")
    item_counts = Counter()
    with path.open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            if row["event"] in RETAILROCKET_TYPES:
                item_counts[row["itemid"]] += 1

    ranked_items = [item for item, _ in item_counts.most_common()]
    if top_items is not None:
        ranked_items = ranked_items[:top_items]
    eligible_items = {item for item in ranked_items
                      if item_counts[item] >= min_item_events}

    user_counts = Counter()
    with path.open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            if row["event"] in RETAILROCKET_TYPES and row["itemid"] in eligible_items:
                user_counts[row["visitorid"]] += 1
    eligible_users = sorted(
        user for user, count in user_counts.items() if count >= min_user_events
    )
    if max_users is not None and len(eligible_users) > max_users:
        eligible_users = random.Random(seed).sample(eligible_users, max_users)
    selected_users = set(eligible_users)

    selected = []
    with path.open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            event_type = RETAILROCKET_TYPES.get(row["event"])
            if event_type is None:
                continue
            if row["visitorid"] not in selected_users or row["itemid"] not in eligible_items:
                continue
            timestamp = datetime.fromtimestamp(int(row["timestamp"]) / 1000, tz=timezone.utc)
            selected.append(_event(row["visitorid"], row["itemid"], event_type, timestamp))

    for _ in range(3):
        subset_items = Counter(event["item"] for event in selected)
        keep_items = {item for item, count in subset_items.items()
                      if count >= min_item_events}
        selected = [event for event in selected if event["item"] in keep_items]
        subset_users = Counter(event["user"] for event in selected)
        keep_users = {user for user, count in subset_users.items()
                      if count >= min_user_events}
        selected = [event for event in selected if event["user"] in keep_users]

    selected.sort(key=lambda event: (event["ts"], event["user"], event["item"]))
    return selected


def write_events_jsonl(events, destination):
    """Сохраняет события в JSONL, близком к формату коллекции interactions."""
    path = Path(destination)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as handle:
        for event in events:
            handle.write(json.dumps({
                "user": event["user"],
                "item": event["item"],
                "type": event["type"],
                "createdAt": event["ts"].isoformat(),
            }, ensure_ascii=False) + "\n")
    return path
