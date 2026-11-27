"""Nyoni Couture geometry service: POST /measure with two base64 JPEGs and a height.

Runs only on Railway's private network; the public API in /server calls it.
Photos are decoded in memory and never written to disk or logged.
"""
from __future__ import annotations

import base64
import json
import os
import socket
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks.python import BaseOptions, vision

from measure import Unusable, check_frame, front_widths, measure, to_view

HERE = Path(__file__).parent
MODEL = os.environ.get("POSE_MODEL", str(HERE / "pose_landmarker_heavy.task"))
CALIB = json.loads((HERE / "calibration.json").read_text())
MAX_BODY = 8 * 1024 * 1024

_landmarker = vision.PoseLandmarker.create_from_options(
    vision.PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=MODEL),
        output_segmentation_masks=True,
        min_pose_detection_confidence=0.5,
    )
)
_lock = threading.Lock()  # the landmarker is not safe to call from two threads at once


def decode(b64: str) -> np.ndarray:
    buf = np.frombuffer(base64.b64decode(b64), dtype=np.uint8)
    img = cv2.imdecode(buf, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("bad_image")
    return cv2.cvtColor(img, cv2.COLOR_BGR2RGB)


def detect(rgb: np.ndarray):
    image = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb))
    with _lock:
        result = _landmarker.detect(image)
    if not result.pose_landmarks:
        raise Unusable("no_person")
    if len(result.pose_landmarks) > 1:
        raise Unusable("more_than_one")
    mask = result.segmentation_masks[0].numpy_view()[:, :, 0]
    return to_view(result.pose_landmarks[0], mask)


def run(front_b64: str, side_b64: str, height_cm: float, debug: bool = False) -> dict:
    front_rgb, side_rgb = decode(front_b64), decode(side_b64)
    front, side = detect(front_rgb), detect(side_rgb)
    out = measure(front, side, height_cm, CALIB)
    if debug:
        out["overlay"] = {"front": overlay(front_rgb, front, out["debug"]["front"], True), "side": overlay(side_rgb, side, out["debug"]["side"], False)}
    else:
        out.pop("debug", None)
    return out


def check(image_b64: str, pose: str) -> dict:
    """Fast framing check on one photo: whole body in frame, facing the right way, arms clear."""
    if pose not in ("front", "side"):
        raise ValueError("bad_pose")
    v = detect(decode(image_b64))
    check_frame(v, pose)
    if pose == "front":
        front_widths(v)  # the same arm test the measurement uses; raises arms_too_close
    return {"pass": True, "issue": None}


def overlay(rgb, v, d, is_front) -> str:
    """Debug picture: mask outline, body points and the rows each girth was read from."""
    img = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR).copy()
    cnts, _ = cv2.findContours(v.mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cv2.drawContours(img, cnts, -1, (0, 255, 255), 2)
    for x, y in v.pts:
        cv2.circle(img, (int(x), int(y)), 4, (255, 0, 255), -1)
    for lo, hi, col in [(0.22, 0.36, (0, 0, 255)), (0.60, 0.86, (0, 200, 0)), (0.92, 1.18, (255, 0, 0))]:
        for f in (lo, hi):
            y = int(d["sh_y"] + f * d["T"])
            cv2.line(img, (0, y), (img.shape[1], y), col, 1)
    if is_front:
        cv2.line(img, (int(d["cx"]), int(d["crotch_y"])), (int(d["cx"]), int(d["ank_y"])), (255, 255, 0), 2)
    ok, png = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 80])
    return base64.b64encode(png.tobytes()).decode()


class Handler(BaseHTTPRequestHandler):
    def _send(self, status: int, body: dict):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/health":
            return self._send(200, {"ok": True, "calibration": CALIB.get("version")})
        self._send(404, {"ok": False, "reason": "not_found"})

    def do_POST(self):
        if self.path not in ("/measure", "/check"):
            return self._send(404, {"ok": False, "reason": "not_found"})
        length = int(self.headers.get("content-length") or 0)
        if not 0 < length <= MAX_BODY:
            return self._send(413, {"ok": False, "reason": "bad_request"})
        try:
            body = json.loads(self.rfile.read(length))
            if self.path == "/check":
                try:
                    return self._send(200, {"ok": True, **check(body["image"], body["pose"])})
                except Unusable as e:
                    return self._send(200, {"ok": True, "pass": False, "issue": e.issue})
            height = float(body["heightCm"])
            if not 120 <= height <= 230:
                raise ValueError
            result = run(body["front"], body["side"], height, bool(body.get("debug")))
            self._send(200, {"ok": True, **result})
        except Unusable as e:
            self._send(422, {"ok": False, "reason": "unusable_photos", "issue": e.issue})
        except (KeyError, ValueError, TypeError, json.JSONDecodeError):
            self._send(400, {"ok": False, "reason": "bad_request"})
        except Exception as e:  # noqa: BLE001 - log the type only, never the photos
            print("measure failed:", type(e).__name__, file=sys.stderr)
            self._send(500, {"ok": False, "reason": "error"})

    def log_message(self, fmt, *args):  # one short line per request, no bodies
        print(f"{self.command} {self.path} {args[1] if len(args) > 1 else ''}", file=sys.stderr)


class DualStackServer(ThreadingHTTPServer):
    """Listens on IPv6 and IPv4, as Railway's private network needs."""

    address_family = socket.AF_INET6

    def server_bind(self):
        self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
        super().server_bind()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8080))
    print(f"geometry service on :{port}, calibration {CALIB.get('version')}", file=sys.stderr)
    try:
        server = DualStackServer(("::", port), Handler)
    except OSError:  # no IPv6 on this machine (local runs); Railway has it
        server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    server.serve_forever()
