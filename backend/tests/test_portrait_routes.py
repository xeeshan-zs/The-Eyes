"""Portrait blend, compression check and benchmark routes."""
import io
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

import httpx
import numpy as np
from PIL import Image

from backend.app import main, portrait


class PortraitRoutesTest(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        lifespan = main.app.router.lifespan_context(main.app)
        await lifespan.__aenter__()
        self.addAsyncCleanup(lifespan.__aexit__, None, None, None)
        sightengine = patch.object(main, "check_image_with_sightengine", AsyncMock(return_value=None))
        self.sightengine = sightengine.start()
        self.addCleanup(sightengine.stop)
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://test")
        self.addAsyncCleanup(self.client.aclose)
        pixels = np.random.default_rng(5).integers(0, 256, (400, 500, 3), dtype=np.uint8)
        self.image = Image.fromarray(pixels)
        stream = io.BytesIO()
        self.image.save(stream, "PNG")
        self.files = {"file": ("noise.png", stream.getvalue(), "image/png")}

    async def test_blend_applies_only_when_a_face_is_found(self):
        specialist = main.MODEL_STATE["portrait"]
        self.assertIsNotNone(specialist, "backend/portrait.pkl must match backend/model.pkl")
        with patch.object(portrait, "face_box", return_value=None):
            plain = (await self.client.post("/predict", files=self.files)).json()
        self.assertEqual(plain["ensemble"]["active_engine"], "FOURIER_ONLY")
        box = (250, 200, 200)
        with patch.object(portrait, "face_box", return_value=box):
            blended = (await self.client.post("/predict", files=self.files)).json()
        self.assertEqual(blended["ensemble"]["active_engine"], "PORTRAIT_BLEND")
        self.assertEqual(blended["local_model"]["feature_version"], portrait.VERSION)

        def ai(result):
            return result["confidence"] if result["prediction"] == "fake" else 1 - result["confidence"]
        w = specialist.eyes_portrait_weight_
        face = specialist.predict_proba(portrait.portrait_features(self.image, box)[None])[0, 1]
        self.assertAlmostEqual(ai(blended), w * face + (1 - w) * ai(plain), places=3)

    async def test_stability_scores_two_copies_without_forwarding_them(self):
        response = await self.client.post("/stability", files=self.files)
        response.raise_for_status()
        rows = response.json()["rows"]
        self.assertEqual([r["quality"] for r in rows], [78, 72])
        self.assertEqual(rows[0]["dimensions"], [500, 400])
        self.assertTrue(all(.5 <= r["confidence"] <= 1 for r in rows))
        self.sightengine.assert_not_awaited()

    async def test_sideways_phone_photos_are_turned_upright(self):
        exif = Image.Exif()
        exif[0x0112] = 6
        stream = io.BytesIO()
        self.image.save(stream, "JPEG", exif=exif)
        result = (await self.client.post("/predict", files={"file": ("p.jpg", stream.getvalue(), "image/jpeg")})).json()
        self.assertEqual(result["diagnostics"]["dimensions"], [400, 500])
        self.assertTrue(result["fft_spectrum_image"].startswith("data:image/jpeg;base64,"))

    async def test_invalid_uploads_are_rejected(self):
        for route in ("/predict", "/stability"):
            bad = await self.client.post(route, files={"file": ("x.png", b"nope", "image/png")})
            self.assertEqual(bad.status_code, 400)
            text = await self.client.post(route, files={"file": ("x.txt", b"nope", "text/plain")})
            self.assertEqual(text.status_code, 400)

    async def test_benchmark_is_served_only_for_the_running_model(self):
        response = await self.client.get("/benchmark")
        response.raise_for_status()
        self.assertTrue(all(t["scores"]["count"] for t in response.json()["tests"]))
        with patch.dict(main.MODEL_STATE, portrait_sha256="other"):
            self.assertEqual((await self.client.get("/benchmark")).status_code, 404)
