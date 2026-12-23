import unittest

import numpy as np
import torch

from hybrid_model import (
    HybridTwoTower,
    _sample_negatives,
    combine_seed_vectors,
    encode_model_vectors,
    evaluate_hybrid_ensemble,
    evaluate_hybrid_model,
    train_hybrid_model,
)
from train_hybrid import make_splits
from train_ncf import seed_everything


class HybridModelTests(unittest.TestCase):
    def setUp(self):
        seed_everything()
        torch.set_num_threads(1)
        self.content = torch.tensor([
            [1.0, 0.0, 0.0, 0.0],
            [0.9, 0.1, 0.0, 0.0],
            [0.0, 1.0, 0.0, 0.0],
            [0.0, 0.9, 0.1, 0.0],
            [0.0, 0.0, 1.0, 0.0],
            [0.0, 0.0, 0.9, 0.1],
        ])
        self.categories = torch.tensor([
            [1.0, 0.0, 0.0, 0.0],
            [1.0, 0.0, 0.0, 0.0],
            [0.0, 1.0, 0.0, 0.0],
            [0.0, 1.0, 0.0, 0.0],
            [0.0, 0.0, 1.0, 0.0],
            [0.0, 0.0, 0.0, 1.0],
        ])
        self.user_index = {"u1": 0, "u2": 1}
        self.item_index = {f"i{index}": index for index in range(6)}
        self.train_pairs = {
            ("u1", "i0"): (None, 1.0),
            ("u1", "i1"): (None, 1.0),
            ("u1", "i2"): (None, 1.0),
            ("u2", "i2"): (None, 1.0),
            ("u2", "i3"): (None, 1.0),
            ("u2", "i4"): (None, 1.0),
        }

    def _category_model(self, use_ids=False):
        return HybridTwoTower(
            n_users=2, n_items=6, id_dim=4,
            content_dim=self.content.shape[1],
            category_dim=self.categories.shape[1],
            hidden=8, out_dim=4, dropout=0.0,
            use_ids=use_ids, use_content=False, use_categories=True,
        )

    def test_category_training_and_evaluation_without_ids(self):
        model = self._category_model()
        before = model.item_tower[0].weight.detach().clone()
        history = train_hybrid_model(
            model, self.train_pairs, self.user_index, self.item_index,
            self.content, self.categories, known_pairs=self.train_pairs,
            epochs=2, negative_ratio=1, batch_size=4, verbose=False,
        )
        self.assertEqual(len(history), 2)
        self.assertTrue(all(np.isfinite(value) and value > 0 for value in history))
        self.assertFalse(torch.equal(before, model.item_tower[0].weight))

        metrics = evaluate_hybrid_model(
            model, self.train_pairs, {"u1": "i3", "u2": "i5"},
            self.user_index, self.item_index, self.content, self.categories,
        )
        self.assertEqual(metrics["model"]["users"], 2)
        self.assertGreaterEqual(metrics["model"]["hit_rate"], 0.0)
        self.assertGreaterEqual(metrics["model"]["ndcg"], 0.0)

    def test_all_feature_groups_train_and_ensemble_average(self):
        model = HybridTwoTower(
            n_users=2, n_items=6, id_dim=4,
            content_dim=self.content.shape[1],
            category_dim=self.categories.shape[1],
            hidden=8, out_dim=4, dropout=0.0,
        )
        train_hybrid_model(
            model, self.train_pairs, self.user_index, self.item_index,
            self.content, self.categories, known_pairs=self.train_pairs,
            epochs=1, negative_ratio=1, batch_size=4, verbose=False,
        )
        single = evaluate_hybrid_model(
            model, self.train_pairs, {"u1": "i3", "u2": "i5"},
            self.user_index, self.item_index, self.content, self.categories,
        )
        ensemble = evaluate_hybrid_ensemble(
            [model], self.train_pairs, {"u1": "i3", "u2": "i5"},
            self.user_index, self.item_index, self.content, self.categories,
        )
        self.assertEqual(single["model"], ensemble["model"])
        averaged = evaluate_hybrid_ensemble(
            [model, model], self.train_pairs, {"u1": "i3", "u2": "i5"},
            self.user_index, self.item_index, self.content, self.categories,
        )
        self.assertAlmostEqual(
            averaged["model"]["ndcg"], single["model"]["ndcg"], places=7
        )

    def test_requires_at_least_one_feature_group(self):
        with self.assertRaises(ValueError):
            HybridTwoTower(
                n_users=2, n_items=6, use_ids=False,
                use_content=False, use_categories=False,
            )

    def test_make_splits_keeps_holdout_out_of_training(self):
        pairs = {("u", f"i{index}"): (index, 1.0) for index in range(5)}
        train_final, train_val, valid, test = make_splits(pairs)
        self.assertEqual(valid, {"u": "i3"})
        self.assertEqual(test, {"u": "i4"})
        self.assertEqual(len(train_final), 4)
        self.assertNotIn(("u", "i4"), train_final)
        self.assertIn(("u", "i3"), train_final)
        self.assertEqual(len(train_val), 3)
        self.assertNotIn(("u", "i3"), train_val)
        self.assertNotIn(("u", "i4"), train_val)

    def test_negative_sampling_excludes_seen(self):
        rng = np.random.default_rng(42)
        negatives = _sample_negatives(rng, 5, {0, 2}, 10)
        self.assertEqual(len(negatives), 3)
        self.assertEqual(set(negatives), {1, 3, 4})

    def test_encode_vectors_and_combine_seeds(self):
        model = self._category_model()
        user_vectors, item_vectors = encode_model_vectors(
            model, self.train_pairs, self.user_index, self.item_index,
            self.content, self.categories,
        )
        self.assertEqual(user_vectors.shape, (2, 4))
        self.assertEqual(item_vectors.shape, (6, 4))
        users, items = combine_seed_vectors(
            [(user_vectors, item_vectors), (user_vectors, item_vectors)]
        )
        self.assertEqual(len(users), 2)
        self.assertEqual(len(items), 2)
        np.testing.assert_allclose(users[0], user_vectors)
        np.testing.assert_allclose(items[1], item_vectors)


if __name__ == "__main__":
    unittest.main()
