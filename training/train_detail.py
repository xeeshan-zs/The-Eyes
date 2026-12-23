"""Add native texture classifiers to an existing spectral-texture-v2 checkpoint.

Run from the repository root. Inputs are the same split-guarded archives as
train_model.py. Neither the audit sets nor user uploads enter the fit.
"""
import argparse
import hashlib
from pathlib import Path
import tempfile
from functools import lru_cache
import zipfile

import joblib
import numpy as np
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingClassifier, StackingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, log_loss, roc_auc_score
from sklearn.model_selection import StratifiedKFold
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from threadpoolctl import threadpool_limits

from backend.app import image_features, native_features
from training.data import ARCHIVE, SCENES, SEED, feature_matrix, select_samples
from training.detail_data import matrix


def fit_detail(source, workers):
    x, y, _, _ = matrix(source, "train", workers)
    v, labels, varied, _ = matrix(source, "validation", workers)
    weights = len(y) / (2 * np.bincount(y)[y])
    print(source.stem, x.shape, "train,", len(labels), "validation", flush=True)
    trees = HistGradientBoostingClassifier(
        learning_rate=.09, max_iter=200 if source == SCENES else 125, max_leaf_nodes=19, min_samples_leaf=24,
        max_features=.4, max_bins=63, l2_regularization=5, random_state=SEED,
        early_stopping=False,
    )
    neural = make_pipeline(StandardScaler(), MLPClassifier(
        hidden_layer_sizes=(96, 32), batch_size=256, random_state=SEED,
        alpha=.5, learning_rate_init=.0008, max_iter=12, tol=0,
    ))
    neural.fit(x, y, mlpclassifier__sample_weight=weights)
    print("Fitting detail trees", flush=True)
    trees.fit(x, y, sample_weight=weights)
    for name, model in (("trees", trees), ("neural", neural)):
        p = model.predict_proba(v)[:, 1]
        print(name, "AUC:", round(roc_auc_score(labels, p), 4),
              "original / JPEG accuracy:",
              [round(accuracy_score(labels[m], p[m] >= .5), 4) for m in (~varied, varied)], flush=True)
    return trees, neural


@lru_cache(maxsize=2)
def blend_inputs(source, workers):
    limit = 250 if source == ARCHIVE else 100000
    # Original validation views only. Match by path rather than zipping rows:
    # the two feature sets have different augmentation and exclusion policies.
    detail, y, edited, paths = matrix(source, "validation", workers)
    base, labels, variants = feature_matrix(source, "validation", limit, workers)
    with zipfile.ZipFile(source) as z:
        lookup = {s.path: i for i, s in enumerate(select_samples(z, "validation", limit))}
    idx = [lookup[p] for p in paths[~edited]]
    np.testing.assert_array_equal(labels[~variants][idx], y[~edited])
    return np.column_stack([base[~variants][idx], detail[~edited]]), y[~edited]


def select_columns(model, columns, example):
    select = ColumnTransformer([("features", "passthrough", columns)]).fit(example)
    return make_pipeline(select, model)


def stack(base, experts, workers):
    # Keep the previous model intact. Fit only the final logistic regression
    # on the validation split, balancing classes within each source.
    samples = [blend_inputs(source, workers) for source in (SCENES, ARCHIVE)]
    x = np.vstack([a for a, _ in samples])
    y = np.concatenate([b for _, b in samples])
    domains = np.repeat([0, 1], [len(b) for _, b in samples])
    groups = 2 * domains + y
    weights = np.where(domains, .7, .3) / np.bincount(groups)[groups]
    weights /= weights.mean()
    n = base.n_features_in_
    models = [("base", select_columns(base, slice(0, n), x[:1]))]
    for name, expert in experts:
        models.append((name, select_columns(expert, slice(n, x.shape[1]), x[:1])))
    columns = np.column_stack([model.predict_proba(x)[:, 1] for _, model in models])
    predictions = np.empty(len(y))
    for train, val in StratifiedKFold(5, shuffle=True, random_state=SEED).split(x, groups):
        classifier = LogisticRegression(C=1)
        classifier.fit(columns[train], y[train], sample_weight=weights[train])
        predictions[val] = classifier.predict_proba(columns[val])[:, 1]
    for i, name in enumerate(("Scenes", "Portraits")):
        mask = domains == i
        for method, scores in (("base", columns[:, 0]), ("blend CV", predictions)):
            print(name, method, "validation accuracy %.4f, loss %.4f, real flagged %.4f" % (
                accuracy_score(y[mask], scores[mask] >= .5), log_loss(y[mask], scores[mask]),
                (scores[mask & (y == 0)] >= .5).mean()))
    model = StackingClassifier(models, final_estimator=LogisticRegression(C=1),
                               cv="prefit", stack_method="predict_proba")
    model.fit(x, y, sample_weight=weights)
    print("Weights", model.final_estimator_.coef_, model.final_estimator_.intercept_)
    model.eyes_compact_model_ = base
    model.eyes_feature_version_ = native_features.VERSION
    model.eyes_training_seed_ = SEED
    return model


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--workers", type=int, default=3)
    args = parser.parse_args()
    if args.output.resolve() == args.base.resolve() or args.workers < 1:
        parser.error("Provide a separate output and a positive worker count.")
    base = joblib.load(args.base)
    if getattr(base, "eyes_feature_version_", None) != image_features.FEATURE_VERSION:
        parser.error("Expected the spectral-texture-v2 base model.")
    with threadpool_limits(limits=args.workers):
        experts = []
        for source in (SCENES, ARCHIVE):
            trees, neural = fit_detail(source, args.workers)
            experts.extend([(source.stem + "_trees", trees), (source.stem + "_neural", neural)])
        model = stack(base, experts, args.workers)
    model.eyes_base_sha256_ = hashlib.sha256(args.base.read_bytes()).hexdigest()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=args.output.parent, delete=False) as tmp:
        joblib.dump(model, tmp, compress=3)
    Path(tmp.name).replace(args.output)


if __name__ == "__main__":
    main()
