"""Train a face-region specialist on two photo sources and report paired scores.

A model trained on the CelebA-HQ portraits alone scored 96% there but fell from
92% to 58% on faces in the public scenes, so both sources are weighted equally.
"""
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import hashlib
import json
import sys
import joblib
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier, VotingClassifier
from sklearn.frozen import FrozenEstimator
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import log_loss
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC
from sklearn.calibration import CalibratedClassifierCV
from sklearn.model_selection import GroupKFold
from threadpoolctl import threadpool_limits

from backend.app.portrait import VERSION
from training.evaluate import metrics
from training.fetch_portraits import DEST
from training.portrait_features import features_path
from training.portrait_scenes import scene_path


def load(split):
    with np.load(features_path(split)) as f:
        faces = dict(f)
    with np.load(scene_path(split)) as f:
        scenes = dict(f)
    # The app skips the portrait model when it finds no face. Training keeps the centered crops.
    keep = faces["found"] | (split == "train")
    y = (faces["family"] != "CelebA-HQ").astype(int)
    parts = [{"x": faces["x"], "y": y, "keys": faces["keys"], "view": faces["view"], "base": faces["base"],
              "pro": faces["family"] == "FLUX1_pro"}]
    parts[0] = {k: v[keep] for k, v in parts[0].items()}
    parts.append({**{k: scenes[k] for k in ("x", "y", "keys", "view", "base")}, "pro": np.zeros(len(scenes["y"]), bool)})
    data = {k: np.concatenate([p[k] for p in parts]) for k in parts[0]}
    data["scene"] = np.repeat([False, True], [len(p["y"]) for p in parts])
    # Every source and class pair carries the same total weight.
    group = data["scene"] * 2 + data["y"]
    data["weight"] = len(group) / (4 * np.bincount(group, minlength=4)[group])
    return data


def fit(job):
    name, x, y, weight, keys = job
    with threadpool_limits(2):
        if name == "trees":
            return HistGradientBoostingClassifier(
                learning_rate=.1, max_iter=135, max_features=.3, max_leaf_nodes=13, l2_regularization=3,
                random_state=29, early_stopping=False).fit(x, y, sample_weight=weight)
        folds = list(GroupKFold(n_splits=3).split(x, y, groups=keys))
        model = (LogisticRegression(C=.01, max_iter=500) if name == "linear" else
                 CalibratedClassifierCV(SVC(C=4), cv=folds, ensemble=False))
        pipe = make_pipeline(StandardScaler(), model)
        return pipe.fit(x, y, **{pipe.steps[-1][0] + "__sample_weight": weight})


def main():
    train, val, test = load("train"), load("validation"), load("test")
    keys = [set(d["keys"]) for d in (train, val, test)]
    if keys[0] & keys[1] or keys[0] & keys[2] or keys[1] & keys[2]:
        raise ValueError("An original was used twice.")
    basefile = Path("backend/model.pkl")
    base = joblib.load(basefile)
    names = ("linear", "svm", "trees")
    if "--reuse-fits" in sys.argv:
        fitted = [joblib.load(DEST / "portrait.pkl").named_estimators_[n].estimator for n in names]
    else:
        with ProcessPoolExecutor(3) as pool:
            fitted = list(pool.map(fit, [(n, train["x"], train["y"], train["weight"], train["keys"]) for n in names]))
    outputs = [m.predict_proba(val["x"])[:, 1] for m in fitted]
    previous = base.predict_proba(val["base"])[:, 1]
    # Select only on validation, and only among blends that leave scene faces no worse than the base model.
    # Weights near 0.85 look best overall but trade scene accuracy for the CelebA-HQ portraits.
    scene = val["scene"]

    def check(p):
        return (log_loss(val["y"], p, sample_weight=val["weight"]),
                log_loss(val["y"][scene], p[scene], sample_weight=val["weight"][scene]),
                np.mean((p[scene] >= .5) != val["y"][scene]))
    _, base_loss, base_error = check(previous)
    options = [(0.0, (1, 1, 1), check(previous))]
    for weights in ((1, 1, 1), (1, 1, 2), (1, 2, 1), (2, 1, 1), (0, 1, 1), (1, 0, 1), (1, 1, 0)):
        face = np.average(outputs, weights=weights, axis=0)
        options += [(w, weights, check(w * face + (1 - w) * previous)) for w in (.1, .2, .3, .4, .5, .6, .75, .85)]
    w, weights, (loss, *_) = min((o for o in options if o[2][1] <= base_loss and o[2][2] <= base_error),
                                 key=lambda o: o[2][0])
    loss = float(loss)
    print("Validation", loss, weights, w, "base alone", options[0][2][0], flush=True)
    model = VotingClassifier([(n, FrozenEstimator(m)) for n, m in zip(names, fitted)],
                             voting="soft", weights=weights).fit(train["x"], train["y"])
    model.eyes_portrait_weight_ = w
    model.eyes_feature_version_ = VERSION
    model.eyes_base_sha256_ = hashlib.sha256(basefile.read_bytes()).hexdigest()
    path = DEST / "portrait.pkl"
    joblib.dump(model, path, compress=3)

    before = base.predict_proba(test["base"])[:, 1]
    after = w * model.predict_proba(test["x"])[:, 1] + (1 - w) * before
    tests = []
    for source, scene in (("Faces in scenes", True), ("Studio portraits", False)):
        for view, label in (("original", "original files"), ("jpeg", "JPEG compressed"), ("scaled", "shrunk and compressed")):
            mask = (test["scene"] == scene) & (test["view"] == view)
            entry = {"name": f"{source}, {label}",
                     "description": ("Test images from the public scene dataset where the detector found a face." if scene else
                                     "CelebA-HQ photos against FLUX.1 and SDXL portraits, where the detector found a face. "
                                     "Half the AI portraits come from FLUX.1 Pro, which was kept out of training."),
                     "scores": metrics(test["y"][mask], after[mask]), "previous": metrics(test["y"][mask], before[mask])}
            pro = mask & test["pro"]
            if pro.any():
                entry["held_out_pro"] = {"count": int(pro.sum()), "previous_correct": int((before[pro] >= .5).sum()),
                                         "updated_correct": int((after[pro] >= .5).sum())}
            tests.append(entry)
            print(entry["name"], {k: round(entry["previous"][k], 3) for k in ("accuracy", "auc")}, "->",
                  {k: round(v, 3) for k, v in entry["scores"].items()}, flush=True)
    result = {"base_sha256": model.eyes_base_sha256_, "portrait_sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
              "portrait_weight": w, "linear_svm_tree_weights": weights, "validation_loss": loss, "tests": tests}
    (DEST / "portrait-results.json").write_text(json.dumps(result, indent=2) + "\n")


if __name__ == "__main__":
    main()
