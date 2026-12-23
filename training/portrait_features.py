"""Generate features and paired test controls without putting derivatives in other splits."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import io
import json
import random
from pathlib import Path
import zipfile

import numpy as np
from PIL import Image
from backend.app import portrait, image_features, native_features
from training.fetch_portraits import DEST
from training.split_guard import fingerprint


def recompress(image, edge, quality):
    out = io.BytesIO()
    image = image.resize((edge, edge), Image.Resampling.LANCZOS)
    image.save(out, 'JPEG', quality=quality, subsampling=2, optimize=False)
    return Image.open(io.BytesIO(out.getvalue())).convert('RGB')


def extract(args):
    key, family, raw, split = args
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    if im.size != (1024, 1024):
        raise ValueError(im.size)
    rng = random.Random(int(key[:12], 16))
    if split == "train":
        views = [("original", im),
                 ("scaled", recompress(im, rng.randint(410, 810), rng.randint(55, 90))),
                 ("jpeg", recompress(im, rng.choice([1024, 896, 960]), rng.randint(62, 86)))]
    else:
        views = [("original", im), ("jpeg", recompress(im, 1024, 78)),
                 ("scaled", recompress(im, 640, 72))]
    rows = []
    for name, image in views:
        box = portrait.face_box(image)
        # Use a centered crop for missed training faces only. In evaluation
        # and the app a missed face always runs through the previous detector.
        features = portrait.portrait_features(image, box or (image.width/2, image.height/2, image.width*.65))
        base = np.empty(0) if split == "train" else np.concatenate((
            image_features.extract_image_features(image), native_features.detail_features(image)))
        rows.append((key, family, name, box is not None, features, base))
    return rows


def features_path(split):
    digest = hashlib.sha256()
    for path in (__file__, portrait.__file__, image_features.__file__, native_features.__file__):
        digest.update(Path(path).read_bytes())
    with zipfile.ZipFile(DEST / "portraits.zip") as archive:
        digest.update(archive.read("splits.json"))
    return DEST / f"{split}-{digest.hexdigest()[:12]}.npz"


def main():
    seen = []
    with zipfile.ZipFile(DEST / "portraits.zip") as z, ThreadPoolExecutor(3) as pool:
        for split, samples in json.loads(z.read("splits.json")).items():
            rows = []
            for index in range(0, len(samples), 32):
                items = []
                for key, family in samples[index:index+32]:
                    raw = z.read(key)
                    ph, thumb = fingerprint(raw)
                    if any((ph ^ a).bit_count() <= 4 and np.mean(np.abs(thumb - b)) < 6 for a,b in seen):
                        continue
                    seen.append((ph, thumb))
                    items.append((key, family, raw, split))
                for group in pool.map(extract, items):
                    rows.extend(group)
                if index % 128 == 0:
                    print(split, index, len(samples), flush=True)
            keys, families, variants, found, x, base = zip(*rows)
            np.savez(features_path(split), keys=keys, family=families, view=variants,
                     found=found, x=np.stack(x), base=np.stack(base))
            print(split, len(rows), "detected", np.mean(found), flush=True)


if __name__ == "__main__":
    main()
