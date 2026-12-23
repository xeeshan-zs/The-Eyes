"""Optional face-region texture specialist. No recognition, embeddings or identity matching."""
from threading import local

import cv2
import numpy as np
from PIL import Image

from .image_features import extract_image_features
from .native_features import detail_features

VERSION = "portrait-v4"
_resources = local()
cv2.setNumThreads(1)


def face_box(image):
    width, height = image.size
    if min(image.size) < 320:
        return None
    if not hasattr(_resources, "detector"):
        _resources.detector = cv2.CascadeClassifier(
            cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    ratio = 320 / max(image.size)
    small = image.convert("L").resize((round(width * ratio), round(height * ratio)), Image.Resampling.BILINEAR)
    faces = _resources.detector.detectMultiScale(np.asarray(small), 1.08, 5, minSize=(48, 48))
    if not len(faces):
        return None
    x, y, w, h = max(faces, key=lambda box: box[2])
    if w / ratio < 128:
        return None
    return (x + w / 2) / ratio, (y + h / 2) / ratio, w / ratio


def portrait_features(image, box):
    cx, cy, width = box
    side = min(round(width * 1.36), *image.size)
    x = min(max(round(cx - side / 2), 0), image.width - side)
    y = min(max(round(cy - side / 2), 0), image.height - side)
    face = image.crop((x, y, x + side, y + side)).convert("RGB")
    # Normalize geometry and discard the source JPEG grid before measuring texture.
    scaled = face.resize((256, 256), Image.Resampling.LANCZOS)
    return np.concatenate((extract_image_features(scaled), detail_features(scaled)))
