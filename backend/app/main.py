"""FastAPI Backend Server for AI vs Real Image Detector.

Endpoints:
- POST /predict: Accepts an image file, extracts spectral and texture features for local inference,
                 generates 2D FFT spectrum visualization and spectral diagnostics,
- GET /health: Health check and model readiness info.
"""

import hashlib
import json
import os
import io
import time
import logging
import warnings
from pathlib import Path
from contextlib import asynccontextmanager
from typing import Optional, Dict, Any

from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, ImageOps
import numpy as np
import joblib
from dotenv import load_dotenv

# Load environment variables from all possible locations
_env_paths = [
    Path(__file__).parent.parent / ".env",
    Path(__file__).parent.parent.parent / ".env",
    Path(".env"),
    Path("backend/.env"),
]
for p in _env_paths:
    if p.exists():
        load_dotenv(p)

from .feature_extractor import (
    FEATURE_VERSION,
    DETAIL_VERSION,
    LEGACY_FEATURE_VERSION,
    generate_fft_spectrum_image,
    select_detector,
    extract_fingerprint,
    compute_spectral_diagnostics,
)
from . import portrait
from .sightengine_service import check_image_with_sightengine

warnings.filterwarnings("ignore", category=UserWarning, module="sklearn")

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("ai_detector.backend")

MODEL_STATE: Dict[str, Any] = {
    "model": None,
    "portrait": None,
    "portrait_sha256": None,
    "model_name": None,
    "classes": None,
    "feature_version": None,
    "model_sha256": None,
}


def load_detector_model():
    """Searches for and loads the scikit-learn model pipeline using joblib."""
    possible_paths = [
        os.path.join(os.path.dirname(__file__), "..", "model.pkl"),
        os.path.join(os.path.dirname(__file__), "..", "..", "model.pkl"),
        os.path.join(os.path.dirname(__file__), "..", "..", "ai_detector_svm.pkl"),
        "model.pkl",
        "ai_detector_svm.pkl",
    ]

    for path in possible_paths:
        abs_path = os.path.abspath(path)
        if os.path.exists(abs_path):
            try:
                with open(abs_path, "rb") as weights:
                    checksum = hashlib.file_digest(weights, "sha256").hexdigest()
                    weights.seek(0)
                    loaded = joblib.load(weights)
                version = getattr(loaded, "eyes_feature_version_", LEGACY_FEATURE_VERSION)
                if version not in (DETAIL_VERSION, FEATURE_VERSION, LEGACY_FEATURE_VERSION):
                    raise ValueError(f"Unsupported feature version {version!r}")
                expected = (40 if version == LEGACY_FEATURE_VERSION
                            else extract_fingerprint(Image.new("RGB", (8, 8)), version).size)
                if getattr(loaded, "n_features_in_", expected) != expected:
                    raise ValueError(f"Model input does not match {version} ({expected} features)")
                classes = getattr(loaded, "classes_", None)
                if classes is None and hasattr(loaded, "named_steps"):
                    for step in loaded.named_steps.values():
                        if hasattr(step, "classes_"):
                            classes = step.classes_
                            break
                MODEL_STATE.update(
                    model=loaded, model_name=os.path.basename(abs_path), feature_version=version, model_sha256=checksum,
                    classes=[
                        int(c) if hasattr(c, "item") and isinstance(c.item(), int) else str(c)
                        for c in classes
                    ] if classes is not None else None,
                )
                logger.info(f"Loaded model: {abs_path} (classes: {MODEL_STATE['classes']})")
                return
            except Exception as e:
                logger.warning(f"Could not load {abs_path}: {e}")

    MODEL_STATE.update(model=None, model_name=None, classes=None, feature_version=None, model_sha256=None)
    logger.warning("No compatible local classifier found.")


def load_portrait_model():
    MODEL_STATE.update(portrait=None, portrait_sha256=None)
    path = Path(__file__).resolve().parents[1] / "portrait.pkl"
    if path.exists():
        model = joblib.load(path)
        if model.eyes_base_sha256_ != MODEL_STATE["model_sha256"]:
            logger.warning("Ignoring portrait weights trained for a different base detector.")
            return
        if model.eyes_feature_version_ != portrait.VERSION or list(model.classes_) != [0, 1]:
            raise ValueError("Unexpected portrait classifier version or class order")
        MODEL_STATE.update(portrait=model, portrait_sha256=hashlib.sha256(path.read_bytes()).hexdigest())


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting AI Detector backend...")
    load_detector_model()
    load_portrait_model()
    yield
    logger.info("Stopping AI Detector backend...")


app = FastAPI(
    title="AI vs Real Image Detector API",
    description="2D FFT Frequency Fingerprint Analysis and AI Image Detection",
    version="2.5.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root_index():
    return {
        "status": "online",
        "service": "The Eyes 2.0 API",
        "version": "2.5.0",
        "endpoints": {
            "predict": "POST /predict",
            "health": "GET /health",
            "benchmark": "GET /benchmark",
            "stability": "POST /stability",
            "documentation": "GET /docs"
        },
        "model_loaded": MODEL_STATE["model"] is not None,
    }


@app.get("/health")
def health_check():
    return {
        "status": "online",
        "model_loaded": MODEL_STATE["model"] is not None,
        "model_file": MODEL_STATE["model_name"],
        "feature_version": MODEL_STATE["feature_version"],
        "model_sha256": MODEL_STATE["model_sha256"],
        "classes": MODEL_STATE["classes"],
        "inference_mode": "local",
        "portrait_sha256": MODEL_STATE["portrait_sha256"],
        "sightengine_configured": bool(os.getenv("SIGHTENGINE_API_USER") and os.getenv("SIGHTENGINE_API_SECRET")),
    }


def run_model_inference(features: np.ndarray, model=None) -> Optional[tuple[str, float]]:
    """Run prediction on the feature vector expected by the loaded model."""
    if model is None:
        model = MODEL_STATE["model"]
    if model is None:
        return None

    features_2d = features.reshape(1, -1) if features.ndim == 1 else features

    try:
        if hasattr(model, "predict_proba"):
            probas = model.predict_proba(features_2d)[0]
            classes = MODEL_STATE.get("classes") or getattr(model, "classes_", [0, 1])

            fake_idx = 1
            for idx, c in enumerate(classes):
                if str(c).lower() in ["fake", "ai", "1", "synthetic", "generated"]:
                    fake_idx = idx
                    break

            fake_prob = float(probas[fake_idx])
            if fake_prob >= 0.50:
                return "fake", round(fake_prob, 4)
            else:
                return "real", round(1.0 - fake_prob, 4)

        elif hasattr(model, "decision_function"):
            score = float(model.decision_function(features_2d)[0])
            fake_prob = float(1.0 / (1.0 + np.exp(-score)))
            if fake_prob >= 0.50:
                return "fake", round(fake_prob, 4)
            else:
                return "real", round(1.0 - fake_prob, 4)

        else:
            pred = model.predict(features_2d)[0]
            is_fake = str(pred).lower() in ["fake", "ai", "1", "true", "synthetic"]
            return ("fake" if is_fake else "real"), 0.88

    except Exception as e:
        logger.error(f"Inference error with model: {e}")
        return None


@app.get("/benchmark")
def benchmark():
    path = Path(__file__).resolve().parents[1] / "portrait-results.json"
    if path.is_file():
        scores = json.loads(path.read_text(encoding="utf8"))
        if (scores["base_sha256"] == MODEL_STATE["model_sha256"] and
                scores["portrait_sha256"] == MODEL_STATE["portrait_sha256"]):
            return scores
    raise HTTPException(status_code=404, detail="No benchmark for the loaded model.")


def classify(image):
    if MODEL_STATE["model"] is None:
        raise HTTPException(status_code=503, detail="The image detector is unavailable.")
    detector = select_detector(MODEL_STATE["model"], image.size)
    version = getattr(detector, "eyes_feature_version_", LEGACY_FEATURE_VERSION)
    features = extract_fingerprint(image, version)
    result = run_model_inference(features, detector)
    if result is None:
        raise HTTPException(status_code=503, detail="The image detector is unavailable.")
    specialist = MODEL_STATE["portrait"]
    box = portrait.face_box(image) if specialist is not None else None
    if box is not None:
        x = portrait.portrait_features(image, box)
        specific = float(specialist.predict_proba(x[None, :])[0, 1])
        base = float(detector.predict_proba(features[None, :])[0, 1])
        w = specialist.eyes_portrait_weight_
        score = w * specific + (1 - w) * base
        result = ("fake" if score >= .5 else "real", round(max(score, 1-score), 4))
        version = portrait.VERSION
    return {"prediction": result[0], "confidence": result[1], "feature_version": version}


async def read_image(file):
    if file.content_type and not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Choose an image file.")
    raw = await file.read(25 * 1024 * 1024 + 1)
    if len(raw) > 25 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File exceeds 25 MB.")
    try:
        image = Image.open(io.BytesIO(raw))
        if image.width * image.height > 32_000_000:
            raise HTTPException(status_code=413, detail="Image exceeds 32 megapixels.")
        image.load()
        # Phones store rotation separately. The face detector needs an upright image.
        image = ImageOps.exif_transpose(image)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid or empty image.") from exc
    return image, raw


@app.post("/stability")
async def stability(file: UploadFile = File(...)):
    """Re-run the local pipeline on two JPEG exports. Never forward these copies."""
    image, _ = await read_image(file)
    image = image.convert("RGB")
    rows = []
    for edge, quality in [(None, 78), (640, 72)]:
        sample = image.copy()
        if edge:
            sample.thumbnail((edge, edge), Image.Resampling.LANCZOS)
        stream = io.BytesIO()
        sample.save(stream, "JPEG", quality=quality, subsampling=2)
        with Image.open(io.BytesIO(stream.getvalue())) as copy:
            rows.append({**classify(copy), "dimensions": copy.size, "quality": quality})
    return {"rows": rows, "model_sha256": MODEL_STATE["model_sha256"],
            "portrait_sha256": MODEL_STATE["portrait_sha256"]}


@app.post("/predict")
async def predict_image(file: UploadFile = File(...)):
    start_time = time.time()

    try:
        image, image_bytes = await read_image(file)

        # 1. 2D FFT Spectrum Image (base64 JPEG)
        fft_spectrum_base64 = generate_fft_spectrum_image(image)

        # 2. Multi-Spectral Diagnostics & 1D Radial Curve
        diagnostics = compute_spectral_diagnostics(image)

        # 3. Use the same feature recipe that produced these weights.
        outcome = classify(image)
        prediction, confidence = outcome["prediction"], outcome["confidence"]
        used_portrait = outcome["feature_version"] == portrait.VERSION

        # 4. Optional Sightengine GenAI Benchmark
        sightengine_res = await check_image_with_sightengine(image_bytes, filename=file.filename or "image.jpg")

        api_confidence = sightengine_res["confidence"] if sightengine_res else None
        api_prediction = sightengine_res["prediction"] if sightengine_res else None

        elapsed_ms = round((time.time() - start_time) * 1000, 2)

        return {
            "prediction": prediction,
            "confidence": confidence,
            "ensemble": {"active_engine": "PORTRAIT_BLEND" if used_portrait else "FOURIER_ONLY",
                         "models_count": 2 if used_portrait else 1, "fallback_notice": None},
            "local_model": {**outcome, "available": True, "model_sha256": MODEL_STATE["model_sha256"],
                            "portrait_sha256": MODEL_STATE["portrait_sha256"]},
            "fft_spectrum_image": fft_spectrum_base64,
            "diagnostics": diagnostics,
            "api_confidence": api_confidence,
            "api_prediction": api_prediction,
            "api_available": sightengine_res is not None,
            "filename": file.filename,
            "file_size_kb": round(len(image_bytes) / 1024.0, 1),
            "processing_time_ms": elapsed_ms,
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Prediction error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Prediction pipeline error: {str(e)}")
