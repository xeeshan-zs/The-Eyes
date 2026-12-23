"""Generate independent native patch features from the existing guarded splits."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import io
from pathlib import Path
import random
import tempfile
import zipfile

import numpy as np
from PIL import Image

from backend.app import native_features as native
from training import data, split_guard
from training.data import ARCHIVE, SCENES, SEED, select_samples

CACHE = ARCHIVE.parent / "features"


def extract(row):
    encoded, seed = row
    with Image.open(io.BytesIO(encoded)) as im:
        patch = native.detail_patch(im)
    original = native.detail_features(patch)
    if not seed:
        return [original]
    # Re-encode both labels with the same range of JPEG quality settings.
    stream = io.BytesIO()
    patch.save(stream, "JPEG", quality=random.Random(seed).randint(55, 92))
    with Image.open(io.BytesIO(stream.getvalue())) as im:
        return [original, native.detail_features(im)]


def matrix(path, split, workers=3):
    digest = hashlib.sha256()
    for module in (native, data, split_guard):
        digest.update(Path(module.__file__).read_bytes())
    digest.update(Path(__file__).read_bytes())
    with zipfile.ZipFile(path) as z:
        limit = 100000 if path == SCENES else (2500 if split == "train" else 250)
        excluded = split_guard.find_exclusions(path)
        samples = [s for s in select_samples(z, split, limit) if s.path not in excluded]
        for s in samples:
            digest.update(f"{s}|{z.getinfo(s.path).CRC}".encode())
        cache = CACHE / f"detail-{path.stem}-{split}-{digest.hexdigest()[:16]}.npz"
        if not cache.exists():
            features, labels, edited, paths = [], [], [], []
            with ThreadPoolExecutor(max_workers=workers) as pool:
                for start in range(0, len(samples), 128):
                    batch = samples[start:start+128]
                    rows = [(z.read(s.path), s.augmentation_seed) for s in batch]
                    for sample, result in zip(batch, pool.map(extract, rows)):
                        for i, v in enumerate(result):
                            features.append(v)
                            labels.append(sample.label)
                            edited.append(bool(i))
                            paths.append(sample.path)
                    if start % 1024 == 0:
                        print(path.stem, split, start, "/", len(samples), flush=True)
            CACHE.mkdir(exist_ok=True, parents=True)
            with tempfile.NamedTemporaryFile(dir=CACHE, delete=False) as out:
                np.savez(out, x=np.stack(features), y=labels, edited=edited, paths=paths)
            Path(out.name).replace(cache)
        with np.load(cache) as f:
            return f["x"], f["y"], f["edited"], f["paths"]


if __name__ == "__main__":
    for source in (SCENES, ARCHIVE):
        for part in ("validation", "train"):
            print(source.stem, part, matrix(source, part)[0].shape, flush=True)
