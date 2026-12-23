import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

import torch

from external_datasets import (
    movielens_events,
    retailrocket_events,
    write_events_jsonl,
)
from train_external import _top_k
from train_ncf import TwoTower


class ExternalDatasetsTest(unittest.TestCase):
    def test_movielens_events_and_jsonl(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            ratings = root / "ratings.csv"
            ratings.write_text(
                "userId,movieId,rating,timestamp\n"
                "1,10,5.0,1000\n"
                "2,20,2.0,2000\n",
                encoding="utf-8",
            )
            events = movielens_events(ratings)
            self.assertEqual(len(events), 2)
            self.assertEqual(events[0]["user"], "1")
            self.assertEqual(events[0]["item"], "10")
            self.assertEqual(events[0]["type"], "view")
            self.assertEqual(events[0]["weight"], 1.0)
            self.assertEqual(
                events[0]["ts"], datetime.fromtimestamp(1000, tz=timezone.utc)
            )
            destination = root / "events.jsonl"
            write_events_jsonl(events, destination)
            lines = destination.read_text(encoding="utf-8").splitlines()
            self.assertEqual(len(lines), 2)
            self.assertIn('"type": "view"', lines[0])

    def test_retailrocket_subset_and_type_mapping(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "events.csv"
            path.write_text(
                "timestamp,visitorid,event,itemid,transactionid\n"
                "1000,1,view,10,\n"
                "2000,1,addtocart,11,\n"
                "3000,1,transaction,10,\n"
                "4000,2,view,10,\n"
                "5000,2,view,11,\n"
                "6000,2,view,12,\n"
                "7000,3,view,10,\n",
                encoding="utf-8",
            )
            events = retailrocket_events(
                path, max_users=2, min_user_events=2, min_item_events=2, seed=42
            )
            self.assertEqual(len(events), 5)
            self.assertEqual({event["user"] for event in events}, {"1", "2"})
            self.assertEqual({event["item"] for event in events}, {"10", "11"})
            by_type = {event["type"] for event in events}
            self.assertEqual(by_type, {"view", "cart_add", "order"})
            self.assertEqual(
                events[0]["ts"], datetime.fromtimestamp(1, tz=timezone.utc)
            )

    def test_top_k_excludes_seen(self):
        scores = torch.tensor([0.1, 0.9, 0.8, 0.7]).numpy()
        top = _top_k(scores, {1}, k=2)
        self.assertEqual(top, [2, 3])

    def test_tiny_training_step(self):
        user_index = {"u1": 0, "u2": 1}
        item_index = {"i1": 0, "i2": 1, "i3": 2}
        train_pairs = {
            ("u1", "i1"): (None, 1.0),
            ("u1", "i2"): (None, 1.0),
            ("u2", "i2"): (None, 1.0),
            ("u2", "i3"): (None, 1.0),
        }
        known_pairs = set(train_pairs) | {("u1", "i3"), ("u2", "i1")}
        model = TwoTower(2, 3)
        from train_external import train_two_tower

        history = train_two_tower(
            model, train_pairs, user_index, item_index, known_pairs,
            epochs=1, negative_ratio=1, batch_size=2,
        )
        self.assertEqual(len(history), 1)
        self.assertTrue(history[0] > 0)


if __name__ == "__main__":
    unittest.main()
