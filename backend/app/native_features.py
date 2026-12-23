"""Native-scale detail for the second classifier, independent of file headers."""

import numpy as np
from PIL import Image
from scipy.fft import dctn, rfft2

SIDE = 256
WINDOW = np.outer(np.hanning(SIDE), np.hanning(SIDE)).astype(np.float32)
VERSION = "native-detail-v3"


def detail_patch(image):
    # Align to 8-pixel blocks so a crop doesn't introduce a random JPEG phase.
    if min(image.size) < SIDE:
        image = image.resize((SIDE, SIDE), Image.Resampling.LANCZOS)
    x, y = ((d - SIDE) // 16 * 8 for d in image.size)
    return image.crop((x, y, x + SIDE, y + SIDE)).convert("RGB")


def detail_features(image):
    patch = detail_patch(image)
    ycc = np.asarray(patch.convert("YCbCr"), dtype=np.float32)
    y = ycc[:, :, 0].copy()
    features = []
    # Relative spectral energy, including narrow peaks obscured by resizing.
    spectrum = np.log1p(np.abs(rfft2((y - y.mean()) * WINDOW)))
    quadrant = (spectrum[1:129, 1:] + spectrum[-1:-129:-1, 1:]) / 2
    folded = (quadrant + quadrant.T) / 2
    bands = folded.mean(axis=0)
    grid = folded.reshape(16, 8, 16, 8).mean(axis=(1, 3))
    features.extend([grid[np.triu_indices(16)] - bands.mean(), bands - bands.mean(),
                     np.diff(bands, n=2)])
    # How often each block frequency survives quantisation and how it varies
    # between flat and detailed regions.
    blocks = y.reshape(32, 8, 32, 8).transpose(0, 2, 1, 3)
    coef = np.abs(dctn(blocks, axes=(2, 3), norm="ortho")).reshape(-1, 64)[:, 1:]
    features.extend([np.log1p(coef.mean(axis=0)), (coef > 2).mean(axis=0),
                     np.log1p(coef.std(axis=0))])
    # Local differences in brightness and both color channels. Use distributions
    # across blocks, avoiding absolute position and subject identity.
    for c in range(3):
        a = ycc[:, :, c].copy()
        dif = np.diff(a, axis=1)
        second = np.diff(dif, axis=1)
        for values in (dif, second):
            counts = np.bincount(np.minimum(np.abs(values).astype(np.int32), 16).ravel(), minlength=17)
            features.append(np.sqrt(counts / values.size))
        for values in (a, np.abs(dif[:, :240]), np.abs(second[:, :240])):
            b = values.reshape(16, 16, -1, 16)
            local = b.std(axis=(1, 3)) if values is a else b.mean(axis=(1, 3))
            features.append(np.log1p(np.sort(local.ravel())[::16]))
        features.append(np.histogram(a, bins=32, range=(0,256))[0] / a.size)
    return np.concatenate(features).astype(np.float32)
