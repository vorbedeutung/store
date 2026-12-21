"""Offline tests: no MongoDB connection or downloaded models required."""
import unittest
from datetime import datetime, timedelta, timezone

import numpy as np
import torch

from train_ncf import (
    TwoTower, build_pairs, export_vectors, negative_pools, ranking_metrics,
    seed_everything, split_holdout, train_model,
)


class TrainingTests(unittest.TestCase):
    def setUp(self):
        seed_everything()
        torch.set_num_threads(1)

    def test_aggregation_and_holdout(self):
        now = datetime.now(timezone.utc)
        events = [dict(user="u", item=str(i), weight=1,
                       ts=now + timedelta(days=i)) for i in range(5)]
        events.append(dict(user="u", item="0", weight=4, ts=now))
        events.append(dict(user="u", item="deleted", weight=5, ts=now))
        pairs = build_pairs(events, {str(i) for i in range(5)})
        self.assertEqual(pairs[("u", "0")][1], 5)
        train, holdout = split_holdout(pairs)
        self.assertEqual(holdout, {"u": "4"})
        self.assertNotIn(("u", "4"), train)

    def test_negatives_exclude_all_known_items(self):
        pools = negative_pools({("u", "a"), ("u", "b")},
                               {"u": 0}, {"a": 0, "b": 1, "c": 2})
        self.assertEqual(pools, {0: [2]})
        self.assertEqual(negative_pools({("u", "a")}, {"u": 0}, {"a": 0}), {0: []})

    def test_metrics(self):
        result = ranking_metrics({"u": ["a", "b"], "v": ["a", "b"]},
                                 {"u": "a", "v": "b"}, k=1)
        self.assertEqual(result["hit_rate"], 0.5)
        self.assertEqual(result["ndcg"], 0.5)
        self.assertIsNone(ranking_metrics({}, {})["hit_rate"])

    def test_training_and_export_preserve_dot_scores(self):
        model = TwoTower(2, 3)
        before = model.user_embedding.weight.detach().clone()
        pairs = {("u", "a"): (datetime.now(), 5),
                 ("v", "b"): (datetime.now(), 1)}
        history = train_model(model, pairs, {"u": 0, "v": 1},
                              {"a": 0, "b": 1, "c": 2}, "cpu", epochs=2)
        self.assertTrue(np.isfinite(history).all())
        self.assertFalse(torch.equal(before, model.user_embedding.weight))
        users, items = export_vectors(model, 2, 3)
        with torch.no_grad():
            actual = model(torch.tensor([0, 1]), torch.tensor([1, 2])).numpy()
        expected = np.array([users[0] @ items[1], users[1] @ items[2]])
        np.testing.assert_allclose(actual, expected, rtol=1e-5, atol=1e-6)

    def test_empty_training_fails_and_dense_user_terminates(self):
        model = TwoTower(1, 1)
        with self.assertRaises(ValueError):
            train_model(model, {}, {"u": 0}, {"a": 0}, "cpu", epochs=1)
        history = train_model(model, {("u", "a"): (datetime.now(), 1)},
                              {"u": 0}, {"a": 0}, "cpu", epochs=1)
        self.assertTrue(np.isfinite(history).all())


if __name__ == "__main__":
    unittest.main()