"""Extract faces from the public scene splits so the portrait model sees more than one photo source."""
from concurrent.futures import ProcessPoolExecutor
import hashlib
import io
from pathlib import Path
import random
import sys
import zipfile

import numpy as np
from PIL import Image
from threadpoolctl import threadpool_limits

from backend.app import image_features, native_features, portrait
from training.data import SCENES, select_samples
from training.fetch_portraits import DEST

WORKERS = 5


def views(image, key, split):
    rng = random.Random(key)
    yield "original", image
    settings = [(rng.uniform(.4, .8), rng.randint(55, 90)), (1, rng.randint(62, 86))] if split == "train" else [(1, 78), (.625, 72)]
    for name, (ratio, quality) in zip(("scaled", "jpeg") if split == "train" else ("jpeg", "scaled"), settings):
        out = io.BytesIO()
        image.resize([round(d * ratio) for d in image.size], Image.Resampling.LANCZOS).save(
            out, "JPEG", quality=quality, subsampling=2)
        yield name, Image.open(io.BytesIO(out.getvalue())).convert("RGB")


def extract(args):
    split, items = args
    rows = []
    with threadpool_limits(1), zipfile.ZipFile(SCENES) as archive:
        for path, label in items:
            with Image.open(io.BytesIO(archive.read(path))) as source:
                image = source.convert("RGB")
            if portrait.face_box(image) is None:
                continue
            for name, view in views(image, path, split):
                box = portrait.face_box(view)
                # The app ignores the portrait model when no face is found, so skip those views too.
                if box is None:
                    continue
                base = np.empty(0) if split == "train" else np.concatenate((
                    image_features.extract_image_features(view), native_features.detail_features(view)))
                rows.append((path, label, name, portrait.portrait_features(view, box), base))
    return rows


def scene_path(split):
    digest = hashlib.sha256()
    for path in (__file__, portrait.__file__, image_features.__file__, native_features.__file__):
        digest.update(Path(path).read_bytes())
    return DEST / f"scenes-{split}-{digest.hexdigest()[:12]}.npz"


def main(split):
    with zipfile.ZipFile(SCENES) as archive:
        items = [(s.path, s.label) for s in select_samples(archive, split, 100_000)]
    jobs = [(split, items[i::WORKERS * 4]) for i in range(WORKERS * 4)]
    with ProcessPoolExecutor(WORKERS) as pool:
        rows = [row for group in pool.map(extract, jobs) for row in group]
    keys, y, view, x, base = zip(*rows)
    np.savez(scene_path(split), keys=keys, y=y, view=view, x=np.stack(x), base=np.stack(base))
    print(split, len(items), "images,", len(set(keys)), "with faces,", len(rows), "views, AI share", np.mean(y), flush=True)


if __name__ == "__main__":
    for name in sys.argv[1:] or ("train", "validation", "test"):
        main(name)
