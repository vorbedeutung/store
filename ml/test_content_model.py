import unittest

import torch

from content_model import (
    ContentTwoTower,
    _sample_negatives,
    evaluate_content_model,
    train_content_model,
    user_tower_document,
)
from train_ncf import seed_everything


class ContentModelTests(unittest.TestCase):
    def setUp(self):
        seed_everything()
        torch.set_num_threads(1)

    def test_training_and_evaluation_without_item_ids(self):
        content = torch.tensor([
            [1.0, 0.0, 0.0, 0.0],
            [0.9, 0.1, 0.0, 0.0],
            [0.0, 1.0, 0.0, 0.0],
            [0.0, 0.9, 0.1, 0.0],
            [0.0, 0.0, 1.0, 0.0],
            [0.0, 0.0, 0.9, 0.1],
        ])
        user_index = {"u1": 0, "u2": 1}
        item_index = {f"i{index}": index for index in range(6)}
        train_pairs = {
            ("u1", "i0"): (None, 1.0),
            ("u1", "i1"): (None, 1.0),
            ("u1", "i2"): (None, 1.0),
            ("u2", "i2"): (None, 1.0),
            ("u2", "i3"): (None, 1.0),
            ("u2", "i4"): (None, 1.0),
        }
        known_pairs = set(train_pairs) | {("u1", "i3"), ("u2", "i5")}
        model = ContentTwoTower(input_dim=4, hidden=8, out_dim=4, dropout=0.0)
        before = model.item_tower[0].weight.detach().clone()
        history = train_content_model(
            model, train_pairs, user_index, item_index, content,
            known_pairs=known_pairs, epochs=2, negative_ratio=1, batch_size=4,
        )
        self.assertEqual(len(history), 2)
        self.assertTrue(all(value > 0 for value in history))
        self.assertFalse(torch.equal(before, model.item_tower[0].weight))

        metrics = evaluate_content_model(
            model, train_pairs, {"u1": "i3", "u2": "i5"},
            user_index, item_index, content,
        )
        self.assertEqual(metrics["model"]["users"], 2)
        self.assertGreaterEqual(metrics["model"]["ndcg"], 0.0)

    def test_user_tower_document_contains_linear_layers(self):
        model = ContentTwoTower(input_dim=4, hidden=8, out_dim=3, dropout=0.0)
        document = user_tower_document(model, metadata={"trainedOn": "test"})
        self.assertEqual(document["model"], "content-two-tower-v1")
        self.assertEqual(len(document["userTower"]), 2)
        self.assertEqual(len(document["userTower"][0]["weight"]), 8)
        self.assertEqual(len(document["userTower"][0]["weight"][0]), 4)
        self.assertEqual(len(document["userTower"][1]["weight"]), 3)
        self.assertEqual(len(document["userTower"][1]["weight"][0]), 8)

    def test_negative_sampling_excludes_seen(self):
        import numpy as np

        rng = np.random.default_rng(42)
        negatives = _sample_negatives(rng, 5, {0, 2}, 10)
        self.assertEqual(len(negatives), 3)
        self.assertEqual(set(negatives), {1, 3, 4})


if __name__ == "__main__":
    unittest.main()
