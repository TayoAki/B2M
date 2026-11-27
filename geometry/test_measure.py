"""Checks the measurement maths on drawn shapes with known sizes. Run: python -m unittest"""
import json
import math
import unittest
from pathlib import Path
from types import SimpleNamespace

import numpy as np

import measure as M

CALIB = json.loads((Path(__file__).parent / "calibration.json").read_text())
FLAT = {"version": "t", "measurements": {k: {"scale": 1.0, "offset": 0.0} for k in M.KEYS}}

# A 180 cm person drawn at 2 px per cm in a 500 x 420 image. Top of head at row 20.
PX = 2.0
H, W = 420, 500
TOP = 20


def cm(y):
    return TOP + y * PX


def person(width_cm: dict, arms_out=True):
    """Front mask: ellipse head, rectangular torso and legs, arms as thin bars."""
    m = np.zeros((H, W), bool)
    cx = W // 2
    yy, xx = np.mgrid[0:H, 0:W]
    m |= ((xx - cx) / 16) ** 2 + ((yy - cm(12)) / 22) ** 2 <= 1  # head
    m[int(cm(22)):int(cm(30)), cx - 12:cx + 12] = True  # neck, 12 cm wide
    torso = [(30, 55, "chest"), (55, 92, "waist"), (92, 100, "hips")]
    for y0, y1, k in torso:
        half = int(width_cm[k] * PX / 2)
        m[int(cm(y0)):int(cm(y1)), cx - half:cx + half] = True
    for side in (-1, 1):  # legs 14 cm wide, 8 cm apart
        x0 = cx + side * 4 * PX
        x1 = cx + side * 18 * PX
        m[int(cm(100)):int(cm(178)), int(min(x0, x1)):int(max(x0, x1))] = True
        m[int(cm(170)):int(cm(180)), int(min(x0, x1)):int(max(x0, x1)) + 10] = True  # feet
        if arms_out:
            ax = cx + side * (width_cm["chest"] / 2 + 10) * PX
            m[int(cm(30)):int(cm(105)), int(ax - 8):int(ax + 8)] = True
            m[int(cm(30)):int(cm(36)), int(min(cx, ax)):int(max(cx, ax))] = True  # shoulders joining the arms
    return m


def landmarks(width_cm, front=True):
    cx = W / 2
    arm = width_cm["chest"] / 2 + 10
    pts = {i: (cx, cm(90)) for i in range(33)}
    sh_half = arm * PX if front else 2
    pts.update({
        0: (cx, cm(10)), 7: (cx - 14, cm(10)), 8: (cx + 14, cm(10)), 9: (cx - 5, cm(17)), 10: (cx + 5, cm(17)),
        11: (cx + sh_half, cm(32)), 12: (cx - sh_half, cm(32)),
        13: (cx + sh_half, cm(62)), 14: (cx - sh_half, cm(62)),
        15: (cx + sh_half, cm(88)), 16: (cx - sh_half, cm(88)),
        23: (cx + 11 * PX, cm(92)), 24: (cx - 11 * PX, cm(92)),
        25: (cx + 11 * PX, cm(135)), 26: (cx - 11 * PX, cm(135)),
        27: (cx + 11 * PX, cm(172)), 28: (cx - 11 * PX, cm(172)),
        29: (cx + 11 * PX, cm(179)), 30: (cx - 11 * PX, cm(179)),
        31: (cx + 14 * PX, cm(179)), 32: (cx - 14 * PX, cm(179)),
    })
    return [SimpleNamespace(x=pts[i][0] / W, y=pts[i][1] / H, visibility=0.99) for i in range(33)]


def side_view(depth_cm):
    """Side photo: same heights, torso drawn as deep as `depth_cm`, shoulders overlapping."""
    v = M.to_view(landmarks(depth_cm, front=False), person(depth_cm, arms_out=False).astype(float))
    return v


WIDTH = {"chest": 34, "waist": 30, "hips": 36}
DEPTH = {"chest": 24, "waist": 22, "hips": 26}


class Geometry(unittest.TestCase):
    def setUp(self):
        self.front = M.to_view(landmarks(WIDTH), person(WIDTH).astype(float))
        self.side = side_view(DEPTH)

    def test_ellipse_perimeter_matches_a_circle(self):
        self.assertAlmostEqual(M.ellipse_perimeter(10, 10), 2 * math.pi * 10, places=6)

    def test_scale_comes_from_height(self):
        self.assertAlmostEqual(M.person_height_px(self.front), 180 * PX, delta=3)

    def test_girths_match_the_drawn_body(self):
        out = M.measure(self.front, self.side, 180, FLAT)["measurements"]
        for k in ("chest", "waist", "hips"):
            want = M.ellipse_perimeter(WIDTH[k] / 2, DEPTH[k] / 2)
            self.assertAlmostEqual(out[k], want, delta=want * 0.04, msg=k)

    def test_inseam_runs_from_crotch_to_ankle(self):
        out = M.measure(self.front, self.side, 180, FLAT)
        self.assertTrue(out["quality"]["legsApart"])
        self.assertAlmostEqual(out["measurements"]["inseam"], 172 - 100, delta=2)

    def test_calibration_is_applied(self):
        c = json.loads(json.dumps(FLAT))
        c["measurements"]["chest"] = {"scale": 1.1, "offset": 2}
        plain = M.measure(self.front, self.side, 180, FLAT)["measurements"]["chest"]
        fitted = M.measure(self.front, self.side, 180, c)["measurements"]["chest"]
        self.assertAlmostEqual(fitted, plain * 1.1 + 2, delta=0.2)

    def test_arms_against_the_body_are_rejected(self):
        closed = M.to_view(landmarks(WIDTH), person({**WIDTH, "chest": 70, "waist": 70}).astype(float))
        with self.assertRaises(M.Unusable) as e:
            M.measure(closed, self.side, 180, FLAT)
        self.assertEqual(e.exception.issue, "arms_too_close")

    def test_feet_out_of_frame_are_rejected(self):
        lm = landmarks(WIDTH)
        for i in (27, 28, 29, 30, 31, 32):
            lm[i].y = 1.05
        with self.assertRaises(M.Unusable) as e:
            M.measure(M.to_view(lm, person(WIDTH).astype(float)), self.side, 180, FLAT)
        self.assertEqual(e.exception.issue, "feet_cut_off")

    def test_default_calibration_has_every_measurement(self):
        self.assertEqual(set(CALIB["measurements"]), set(M.KEYS))


if __name__ == "__main__":
    unittest.main()
