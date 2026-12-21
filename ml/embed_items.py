"""
Векторизация товаров каталога предобученной нейросетью (sentence-transformers,
многоязычный MiniLM-L12). Векторы нормируются и складываются в коллекцию
item_vectors MongoDB. Бэкенд по ним считает блок «Похожие товары»
(косинусная близость текстовых описаний).

Текст товара = title + config + desc + категории, поэтому модель улавливает
семантику: «SSD Samsung 980 1TB» окажется рядом с «SSD Kingston 1TB», даже
если эти товары никто никогда не покупал (решение cold-start проблемы).

Запуск: ml/.venv/Scripts/python.exe ml/embed_items.py
"""
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

from pymongo import MongoClient
from sentence_transformers import SentenceTransformer

ROOT = Path(__file__).resolve().parent.parent
MODEL_NAME = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"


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


def item_text(item):
    """Текстовое представление товара для векторизации."""
    parts = [item.get("title") or ""]
    if item.get("config"):
        parts.append(str(item["config"]))
    if item.get("desc"):
        parts.append(str(item["desc"]))
    categories = item.get("categories") or []
    if categories:
        parts.append("Категории: " + ", ".join(categories))
    return "\n".join(parts)


def main():
    load_env()
    client = MongoClient(os.environ["DB_URL"])
    db = client[os.environ["DB_NAME"]]

    items = list(db.catalogue.find({}))
    if not items:
        print("catalogue is empty — nothing to embed")
        sys.exit(1)
    print(f"Loaded {len(items)} items from catalogue")

    print(f"Loading model {MODEL_NAME}...")
    model = SentenceTransformer(MODEL_NAME)

    texts = [item_text(item) for item in items]
    print("Encoding item texts...")
    vectors = model.encode(
        texts,
        batch_size=32,
        show_progress_bar=True,
        normalize_embeddings=True,  # косинусная близость = скалярное произведение
    )

    now = datetime.now(timezone.utc)
    docs = [
        {
            "kind": "item",
            "id": item["_id"],
            "model": MODEL_NAME,
            "dim": int(len(vector)),
            "vector": [float(x) for x in vector],
            "trainedAt": now,
        }
        for item, vector in zip(items, vectors)
    ]
    db.item_vectors.delete_many({})
    db.item_vectors.insert_many(docs)
    print(f"Stored {len(docs)} item vectors into item_vectors (dim={docs[0]['dim']})")


if __name__ == "__main__":
    main()
