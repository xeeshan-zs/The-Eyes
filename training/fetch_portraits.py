"""Download just the two pinned portrait samples and verify their LFS digests."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen, Request
import time

DEST = Path(__file__).resolve().parents[1] / "data-set" / "modern"
SOURCES = [
    ("bitmind/SyntheticFacesHighQuality-T2I", "c7f422bdcaf4ffe1ced6da49198845c874221a03", "small-sample.zip"),
    ("pouya-haghi/celeba-hq-1k", "f0f8020f67136d87151bd653929f3af9b0e45e39", "data/train-00000-of-00001.parquet"),
]


def fetch(repo, revision, name):
    folder = name.rpartition("/")[0]
    with urlopen(f"https://huggingface.co/api/datasets/{repo}/tree/{revision}/{folder}", timeout=60) as r:
        info = next(f for f in json.load(r) if f["path"] == name)
    expected, size = info["lfs"]["oid"], info["size"]
    path = DEST / Path(name).name
    if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() == expected:
        return
    chunk = 4 * 1024 * 1024
    url = f"https://huggingface.co/datasets/{repo}/resolve/{revision}/{name}"
    def part(start):
        end = min(start + chunk, size) - 1
        cache = DEST / f"{expected}.{start}.part"
        if cache.exists() and cache.stat().st_size == end - start + 1:
            return cache
        for attempt in range(5):
            try:
                req = Request(f"{url}?part={start}&try={attempt}", headers={"Range": f"bytes={start}-{end}"})
                with urlopen(req, timeout=90) as r:
                    if not r.headers.get("Content-Range", "").startswith(f"bytes {start}-{end}/"):
                        raise RuntimeError(str(r.status))
                    payload = r.read()
                    if len(payload) != end - start + 1:
                        raise ValueError("short download")
                cache.write_bytes(payload)
                return cache
            except Exception as exc:
                print(name, start, str(exc)[:110], flush=True)
                if attempt == 4:
                    raise
                time.sleep(2 ** attempt)
    print(repo, size, flush=True)
    temp = path.with_suffix(".partial")
    with ThreadPoolExecutor(5) as workers, temp.open("wb") as out:
        parts = list(workers.map(part, range(0, size, chunk)))
        for f in parts:
            out.write(f.read_bytes())
    with temp.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
            raise ValueError("Download digest mismatch")
    temp.replace(path)
    for f in parts:
        f.unlink()
    print("Verified", path.name, expected, flush=True)


if __name__ == "__main__":
    DEST.mkdir(parents=True, exist_ok=True)
    for source in SOURCES:
        fetch(*source)
