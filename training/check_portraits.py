"""Check the portrait blend on photos from sources it never trained on.

Without arguments this counts false alarms on BSDS300 photos with a detected face.
Run from the project root with python -m training.check_portraits [image ...].
"""
import io
from pathlib import Path
import sys
import tarfile

from PIL import Image

from backend.app import main as app, portrait
from training.data import ROOT


def scores(raw):
    """AI scores without and with the portrait model, or None when no face is found."""
    with Image.open(io.BytesIO(raw)) as image:
        image.load()
    if portrait.face_box(image) is None:
        return None
    after = app.classify(image)
    specialist, app.MODEL_STATE["portrait"] = app.MODEL_STATE["portrait"], None
    try:
        before = app.classify(image)
    finally:
        app.MODEL_STATE["portrait"] = specialist
    return [r["confidence"] if r["prediction"] == "fake" else 1 - r["confidence"] for r in (before, after)]


def main(paths):
    app.load_detector_model()
    app.load_portrait_model()
    if app.MODEL_STATE["portrait"] is None:
        raise SystemExit("No portrait model matches backend/model.pkl")
    for path in paths:
        print(Path(path).name, scores(Path(path).read_bytes()) or "no face found")
    if paths:
        return
    with tarfile.open(ROOT / "data-set/BSDS300-images.tgz", "r:gz") as archive:
        rows = [s for i in archive if i.isfile() and i.name.endswith(".jpg") and (s := scores(archive.extractfile(i).read()))]
    print(len(rows), "photos with faces. Flagged as AI without and with the portrait model:",
          *(sum(r[i] >= .5 for r in rows) for i in (0, 1)))


if __name__ == "__main__":
    main(sys.argv[1:])
