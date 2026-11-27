"""Body measurements from a front and a side photo, using MediaPipe's pose
landmarks (33 body points) and its person mask.

Lengths (shoulders, sleeve, inseam) come from distances between body points.
Girths (chest, waist, hips, neck) come from the body's width in the front
photo and its depth in the side photo at the same height, treated as an
ellipse, then corrected by the calibration in calibration.json, which is
fitted from tape measurements taken by tailors (see scripts/calibrate.mjs).

The person's height is the scale: everything is measured in pixels and
converted using their height in pixels from the top of the head to the soles.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

# MediaPipe pose landmark indices.
NOSE, L_EAR, R_EAR, MOUTH_L, MOUTH_R = 0, 7, 8, 9, 10
L_SH, R_SH, L_EL, R_EL, L_WR, R_WR = 11, 12, 13, 14, 15, 16
L_HIP, R_HIP, L_KNEE, R_KNEE, L_ANK, R_ANK = 23, 24, 25, 26, 27, 28
L_HEEL, R_HEEL, L_FOOT, R_FOOT = 29, 30, 31, 32

KEYS = ["chest", "waist", "hips", "shoulders", "sleeve", "neck", "inseam"]


@dataclass
class View:
    """One photo: landmarks in pixels, visibility per landmark, and a person mask."""

    pts: np.ndarray  # (33, 2) x, y in pixels
    vis: np.ndarray  # (33,)
    inframe: np.ndarray  # (33,) True when the landmark lies inside the photo
    mask: np.ndarray  # (H, W) bool
    width: int
    height: int


class Unusable(Exception):
    def __init__(self, issue: str):
        super().__init__(issue)
        self.issue = issue


def to_view(landmarks, mask: np.ndarray) -> View:
    h, w = mask.shape[:2]
    pts = np.array([[l.x * w, l.y * h] for l in landmarks], dtype=float)
    vis = np.array([getattr(l, "visibility", 1.0) or 0.0 for l in landmarks], dtype=float)
    inframe = np.array([-0.01 <= l.x <= 1.01 and -0.01 <= l.y <= 1.005 for l in landmarks])
    return View(pts, vis, inframe, largest_component(mask > 0.5), w, h)


def largest_component(binary: np.ndarray) -> np.ndarray:
    """Keep the biggest blob in the mask, dropping stray bits of background."""
    import cv2

    n, labels, stats, _ = cv2.connectedComponentsWithStats(binary.astype(np.uint8), connectivity=8)
    if n <= 1:
        return binary
    biggest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    return labels == biggest


def run_width(mask: np.ndarray, y: float, cx: float, clip: tuple[float, float] | None = None) -> float:
    """Width in pixels of the solid run of person pixels on row y that contains x = cx."""
    row = mask[int(round(min(max(y, 0), mask.shape[0] - 1)))]
    x = int(round(min(max(cx, 0), mask.shape[1] - 1)))
    if not row[x]:
        on = np.flatnonzero(row)
        if on.size == 0:
            return 0.0
        x = int(on[np.argmin(np.abs(on - x))])
    left = x
    while left > 0 and row[left - 1]:
        left -= 1
    right = x
    while right < row.size - 1 and row[right + 1]:
        right += 1
    if clip:
        left, right = max(left, clip[0]), min(right, clip[1])
    return float(max(0, right - left + 1))


def run_edges(mask: np.ndarray, y: float, cx: float) -> tuple[int, int] | None:
    row = mask[int(round(min(max(y, 0), mask.shape[0] - 1)))]
    x = int(round(min(max(cx, 0), mask.shape[1] - 1)))
    if not row[x]:
        return None
    left = x
    while left > 0 and row[left - 1]:
        left -= 1
    right = x
    while right < row.size - 1 and row[right + 1]:
        right += 1
    return left, right


def band(mask, y0, y1, cx, clip=None, steps=24) -> np.ndarray:
    ys = np.linspace(y0, y1, steps)
    return np.array([run_width(mask, y, cx, clip) for y in ys])


def torso_band(mask, y0, y1, cx, arms, min_clear=0.3, steps=24) -> np.ndarray:
    """Torso widths on rows between y0 and y1, skipping rows where an arm touches the body.

    `arms` is a function giving the x of the left and right arm's centre line at a row.
    A row is only trusted when the torso's run ends before reaching either arm.
    Raises Unusable when too few rows are clear, i.e. the arms are held against the body.
    """
    widths = []
    ys = np.linspace(y0, y1, steps)
    for y in ys:
        edges = run_edges(mask, y, cx)
        if not edges:
            continue
        ax0, ax1 = arms(y)
        if edges[0] > ax0 and edges[1] < ax1:
            widths.append(edges[1] - edges[0] + 1)
    if len(widths) < max(3, min_clear * steps):
        raise Unusable("arms_too_close")
    return np.array(widths, dtype=float)


def first_clear_rows(mask, y0, y1, cx, arms, want=5, steps=60) -> np.ndarray:
    """Torso widths on the first `want` rows below y0 where neither arm touches the body.

    In a front photo the upper arms overlap the chest at armpit height even when held
    out, so the chest width is read just below the point where they come clear.
    """
    widths = []
    for y in np.linspace(y0, y1, steps):
        edges = run_edges(mask, y, cx)
        if not edges:
            continue
        ax0, ax1 = arms(y)
        if edges[0] > ax0 and edges[1] < ax1:
            widths.append(edges[1] - edges[0] + 1)
            if len(widths) == want:
                break
    if len(widths) < 3:
        raise Unusable("arms_too_close")
    return np.array(widths, dtype=float)


def arm_lines(P: np.ndarray):
    """x of each arm's centre line at a given row, from shoulder, elbow and wrist points."""
    sides = sorted([(P[L_SH], P[L_EL], P[L_WR]), (P[R_SH], P[R_EL], P[R_WR])], key=lambda t: t[0][0])

    def x_at(chain, y):
        (sx, sy), (ex, ey), (wx, wy) = chain
        if y <= ey:
            t = 0 if ey == sy else (y - sy) / (ey - sy)
            return sx + t * (ex - sx)
        t = 0 if wy == ey else (y - ey) / (wy - ey)
        return ex + t * (wx - ex)

    return lambda y: (x_at(sides[0], y), x_at(sides[1], y))


def ellipse_perimeter(a: float, b: float) -> float:
    """Ramanujan's approximation for an ellipse with semi-axes a and b."""
    return math.pi * (3 * (a + b) - math.sqrt((3 * a + b) * (a + 3 * b)))


def check_frame(v: View, pose: str) -> None:
    need = [NOSE, L_SH, R_SH, L_HIP, R_HIP, L_ANK, R_ANK, L_HEEL, R_HEEL]
    if not v.inframe[[L_HEEL, R_HEEL, L_ANK, R_ANK, L_FOOT, R_FOOT]].all():
        raise Unusable("feet_cut_off")
    if v.mask[: max(1, v.height // 200)].any() or not v.inframe[NOSE]:
        raise Unusable("head_cut_off")
    if pose == "front" and np.min(v.vis[need]) < 0.5:
        raise Unusable("not_facing")
    body_h = person_height_px(v)
    if body_h < 0.45 * v.height:
        raise Unusable("too_far")
    if pose == "front":
        span = abs(v.pts[L_SH, 0] - v.pts[R_SH, 0])
        if span < 0.12 * body_h:
            raise Unusable("not_facing")
    else:
        span = abs(v.pts[L_SH, 0] - v.pts[R_SH, 0])
        if span > 0.12 * body_h:
            raise Unusable("not_side_on")


def person_height_px(v: View) -> float:
    rows = np.flatnonzero(v.mask.any(axis=1))
    if rows.size == 0:
        raise Unusable("no_person")
    top = float(rows[0])
    heel = float(max(v.pts[[L_HEEL, R_HEEL, L_FOOT, R_FOOT], 1]))
    bottom = float(rows[-1])
    # The mask can run into a shadow on the floor; never trust it far below the heels.
    bottom = min(bottom, heel + 0.012 * (heel - top))
    return bottom - top


def mean(*ys):
    return float(np.mean(ys))


def front_torso(v: View):
    """Shoulder row, torso length, centre line and arm lines for a front photo."""
    P = v.pts
    sh_y, hip_y = mean(P[L_SH, 1], P[R_SH, 1]), mean(P[L_HIP, 1], P[R_HIP, 1])
    cx = mean(P[L_SH, 0], P[R_SH, 0], P[L_HIP, 0], P[R_HIP, 0])
    return sh_y, hip_y - sh_y, cx, arm_lines(P)


def front_widths(v: View) -> tuple[float, float]:
    """Chest and waist widths in pixels. Raises arms_too_close if the arms hide the torso."""
    sh_y, T, cx, arms = front_torso(v)
    chest = float(np.max(first_clear_rows(v.mask, sh_y + 0.22 * T, sh_y + 0.55 * T, cx, arms)))
    waist = float(np.percentile(torso_band(v.mask, sh_y + 0.60 * T, sh_y + 0.86 * T, cx, arms), 10))
    return chest, waist


def measure(front: View, side: View, height_cm: float, calib: dict) -> dict:
    check_frame(front, "front")
    check_frame(side, "side")

    f_scale = height_cm / person_height_px(front)
    s_scale = height_cm / person_height_px(side)
    P, Q = front.pts, side.pts

    # Front photo: torso landmarks.
    sh_y, hip_y = mean(P[L_SH, 1], P[R_SH, 1]), mean(P[L_HIP, 1], P[R_HIP, 1])
    T = hip_y - sh_y
    cx = mean(P[L_SH, 0], P[R_SH, 0], P[L_HIP, 0], P[R_HIP, 0])
    # Hands hang beside the hips; keep them out of the hip width.
    hand = 0.022 * person_height_px(front)
    wr = sorted([P[L_WR, 0], P[R_WR, 0]])
    hip_clip = (wr[0] + hand, wr[1] - hand)

    chest_w, waist_w = front_widths(front)
    hips_w = float(np.percentile(band(front.mask, sh_y + 0.92 * T, sh_y + 1.18 * T, cx, hip_clip), 90))
    mouth_y = mean(P[MOUTH_L, 1], P[MOUTH_R, 1])
    neck_w = float(np.percentile(band(front.mask, mouth_y + 0.25 * (sh_y - mouth_y), sh_y - 0.06 * T, cx), 10))

    # Side photo: the same heights, measured as fractions of that photo's torso.
    ssh_y, ship_y = mean(Q[L_SH, 1], Q[R_SH, 1]), mean(Q[L_HIP, 1], Q[R_HIP, 1])
    sT = ship_y - ssh_y
    scx = mean(Q[L_SH, 0], Q[R_SH, 0], Q[L_HIP, 0], Q[R_HIP, 0])
    chest_d = float(np.median(band(side.mask, ssh_y + 0.22 * sT, ssh_y + 0.36 * sT, scx)))
    waist_d = float(np.percentile(band(side.mask, ssh_y + 0.60 * sT, ssh_y + 0.86 * sT, scx), 10))
    hips_d = float(np.percentile(band(side.mask, ssh_y + 0.92 * sT, ssh_y + 1.18 * sT, scx), 90))
    ear = Q[L_EAR] if side.vis[L_EAR] >= side.vis[R_EAR] else Q[R_EAR]
    ncx = mean(ear[0], Q[L_SH, 0], Q[R_SH, 0])
    smouth_y = mean(Q[MOUTH_L, 1], Q[MOUTH_R, 1])
    neck_d = float(np.percentile(band(side.mask, smouth_y + 0.25 * (ssh_y - smouth_y), ssh_y - 0.06 * sT, ncx), 10))

    def girth(w_px, d_px):
        return ellipse_perimeter(w_px * f_scale / 2, d_px * s_scale / 2)

    # Lengths from the front photo.
    dist = lambda a, b: float(np.hypot(*(P[a] - P[b])))
    shoulders = abs(P[L_SH, 0] - P[R_SH, 0]) * f_scale
    sleeve = mean(dist(L_SH, L_EL) + dist(L_EL, L_WR), dist(R_SH, R_EL) + dist(R_EL, R_WR)) * f_scale

    # Crotch: walk down the centre line from the hips until it leaves the body.
    mid_x = mean(P[L_HIP, 0], P[R_HIP, 0])
    ank_y = mean(P[L_ANK, 1], P[R_ANK, 1])
    crotch_y, legs_apart = None, False
    for y in np.arange(hip_y, ank_y, 1.0):
        if not front.mask[int(y), int(round(mid_x))]:
            crotch_y, legs_apart = float(y), True
            break
    if crotch_y is None:  # Legs together: fall back to the usual crotch height.
        crotch_y = hip_y + 0.14 * T
    inseam = (ank_y - crotch_y) * f_scale

    raw = {
        "chest": girth(chest_w, chest_d),
        "waist": girth(waist_w, waist_d),
        "hips": girth(hips_w, hips_d),
        "neck": girth(neck_w, neck_d),
        "shoulders": shoulders,
        "sleeve": sleeve,
        "inseam": inseam,
    }
    out = {}
    for k in KEYS:
        c = calib["measurements"][k]
        out[k] = round(raw[k] * c["scale"] + c["offset"], 1)
    return {
        "measurements": out,
        "raw": {k: round(v, 2) for k, v in raw.items()},
        "quality": {
            "legsApart": legs_apart,
            "frontVisibility": round(float(np.min(front.vis[[L_SH, R_SH, L_HIP, R_HIP, L_ANK, R_ANK]])), 2),
            "sideVisibility": round(float(np.max(side.vis[[L_SH, R_SH]])), 2),
        },
        "calibration": calib.get("version", "default"),
        "debug": {
            "front": {"cx": cx, "sh_y": sh_y, "T": T, "crotch_y": crotch_y, "ank_y": ank_y, "hip_clip": hip_clip},
            "side": {"cx": scx, "sh_y": ssh_y, "T": sT, "neck_cx": ncx},
        },
    }
