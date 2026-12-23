"""Extract balanced, split-by-original portraits for local ML coursework."""
import hashlib
import json
import random
import zipfile
from pathlib import Path

import pyarrow.parquet as pq

from training.fetch_portraits import DEST

SEED = 51037


def main():
    rng = random.Random(SEED)
    # Pinned sample actually contains three generator families. Hold FLUX pro out.
    real = []
    for batch in pq.ParquetFile(DEST / "train-00000-of-00001.parquet").iter_batches(batch_size=32, columns=["image"]):
        real.extend(row["image"]["bytes"] for row in batch.to_pylist())
    rng.shuffle(real)
    seen = set()
    splits = {}
    with zipfile.ZipFile(DEST / "small-sample.zip") as ai, zipfile.ZipFile(DEST / "portraits.zip", "w") as out:
        names = {group: [n for n in ai.namelist() if n.startswith(group + "_image")]
                 for group in ("FLUX1_dev", "FLUX1_pro", "SDXL")}
        for items in names.values():
            rng.shuffle(items)
        for split, count in (("test", 200), ("validation", 120), ("train", 700)):
            samples = []
            for i in range(count):
                family = "FLUX1_pro" if split == "test" and i < 100 else ("SDXL" if i % 2 else "FLUX1_dev")
                for source in ("CelebA-HQ", family):
                    while True:
                        raw = real.pop() if source == "CelebA-HQ" else ai.read(names[source].pop())
                        key = hashlib.sha256(raw).hexdigest()
                        if key not in seen:
                            break
                    seen.add(key)
                    out.writestr(key, raw)
                    samples.append([key, source])
            splits[split] = samples
            print(split, len(samples))
        out.writestr("splits.json", json.dumps(splits))


if __name__ == "__main__":
    main()
