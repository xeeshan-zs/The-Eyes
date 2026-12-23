"""Contract tests for the v3 and existing v2 inputs."""
from unittest import TestCase

import numpy as np
from PIL import Image

from backend.app.feature_extractor import DETAIL_VERSION, FEATURE_VERSION, extract_fingerprint
from backend.app.native_features import detail_patch


class DetailFeaturesTest(TestCase):
    def test_v3_preserves_v2_prefix_and_supports_small_inputs(self):
        for mode, size in (("L", (1, 1)), ("RGB", (256, 256)), ("RGBA", (257, 88))):
            with self.subTest(mode=mode, size=size):
                image = Image.new(mode, size)
                previous = extract_fingerprint(image, FEATURE_VERSION)
                new = extract_fingerprint(image, DETAIL_VERSION)
                self.assertEqual(previous.shape, (474,))
                self.assertEqual(new.shape, (1389,))
                self.assertEqual(new.dtype, np.float32)
                self.assertTrue(np.isfinite(new).all())
                np.testing.assert_array_equal(new[:474], previous)

    def test_patch_preserves_native_pixels_and_block_alignment(self):
        pixels = np.random.default_rng(321).integers(0, 256, (391, 577, 3), dtype=np.uint8)
        patch = detail_patch(Image.fromarray(pixels))
        np.testing.assert_array_equal(np.asarray(patch), pixels[64:320, 160:416])

    def test_scene_context_can_change_outside_the_patch(self):
        image = Image.new("RGB", (512, 512), "gray")
        outside = image.copy()
        outside.paste("white", (0, 0, 64, 64))
        before = extract_fingerprint(image, DETAIL_VERSION)
        after = extract_fingerprint(outside, DETAIL_VERSION)
        np.testing.assert_array_equal(before[474:], after[474:])
        self.assertFalse(np.array_equal(before[:474], after[:474]))
