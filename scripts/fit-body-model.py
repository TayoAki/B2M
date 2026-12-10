"""Fits the body model the scan uses, from the US Army's ANSUR II anthropometric survey
(public data: https://www.openlab.psu.edu/ansur2/ , 4,082 men and 1,986 women measured with
tape and calipers).

The photo scan sees a body's width (front photo) and depth (side photo) at the chest, waist
and hips. Turning those into a tape-measure girth by treating the cross-section as an ellipse
is systematically off, because bodies aren't ellipses. ANSUR II measured width, depth AND
girth on the same people, so the relationship can be learned instead. The same data gives
estimates from height and weight alone, used when a photo reading is missing or weak.

Writes src/lib/body-model-data.ts and prints cross-validated accuracy against the ellipse.

    python3 scripts/fit-body-model.py --data <folder with ANSUR_II_MALE_Public.csv and _FEMALE_>
"""
from __future__ import annotations

import argparse
import csv
import json
import math
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src" / "lib" / "body-model-data.ts"


def load(path: Path) -> dict[str, np.ndarray]:
    with path.open(newline="", encoding="latin-1") as f:
        rows = list(csv.DictReader(f))
    cols = {}
    for k in rows[0]:
        try:
            cols[k] = np.array([float(r[k]) for r in rows])
        except ValueError:
            pass
    return cols


def ellipse(a, b):
    return math.pi * (3 * (a + b) - np.sqrt((3 * a + b) * (a + 3 * b)))


def fit(X: np.ndarray, y: np.ndarray) -> np.ndarray:
    A = np.column_stack([X, np.ones(len(X))])
    coef, *_ = np.linalg.lstsq(A, y, rcond=None)
    return coef


def predict(coef, X):
    return np.column_stack([X, np.ones(len(X))]) @ coef


def cv_mae(X, y, folds=10, seed=1):
    """Mean absolute error on people each fit never saw (k-fold)."""
    idx = np.random.default_rng(seed).permutation(len(y))
    errs = []
    for k in range(folds):
        test = idx[k::folds]
        train = np.setdiff1d(idx, test)
        errs.append(np.abs(predict(fit(X[train], y[train]), X[test]) - y[test]))
    return float(np.mean(np.concatenate(errs)))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--sex", default="MALE", choices=["MALE", "FEMALE"])
    a = ap.parse_args()
    d = load(Path(a.data) / f"ANSUR_II_{a.sex}_Public.csv")
    cm = lambda k: d[k] / 10.0  # mm -> cm
    H = cm("stature")
    W = d["weightkg"] / 10.0  # hectograms -> kg
    bmi = W / (H / 100) ** 2

    # The girths the app shows: (name, ANSUR girth, ANSUR width, ANSUR depth).
    girths = [
        ("chest", "chestcircumference", "chestbreadth", "chestdepth"),
        ("waist", "waistcircumference", "waistbreadth", "waistdepth"),
        ("hips", "buttockcircumference", "hipbreadth", "buttockdepth"),
    ]
    model = {
        "source": "ANSUR II " + a.sex.lower() + " public data (US Army, 2012), n=" + str(len(H)),
        "units": "cm and kg",
        "photo": {},
        "basics": {},
        "lengths": {},
        "accuracy_cm": {},
    }
    print(f"{a.sex}: {len(H)} people. Mean absolute error, cm, on people the fit never saw:\n")
    print(f"{'':10} {'ellipse':>8} {'height+weight':>14} {'photo model':>12} {'photo, noisy':>13}")
    rng = np.random.default_rng(7)
    for name, g, b, dp in girths:
        y, B, D = cm(g), cm(b), cm(dp)
        e = ellipse(B / 2, D / 2)
        # Width and depth carry the shape; height and weight steady it.
        Xp = np.column_stack([B, D, H, W])
        Xb = np.column_stack([H, W, bmi])
        cp, cb = fit(Xp, y), fit(Xb, y)
        # What a photo really gives: width and depth off by a centimetre or so.
        Bn, Dn = B + rng.normal(0, 1.0, len(B)), D + rng.normal(0, 1.0, len(D))
        noisy = float(np.mean(np.abs(predict(cp, np.column_stack([Bn, Dn, H, W])) - y)))
        acc = {"ellipse": float(np.mean(np.abs(e - y))), "basics": cv_mae(Xb, y), "photo": cv_mae(Xp, y), "photoNoisy1cm": noisy}
        print(f"{name:10} {acc['ellipse']:8.2f} {acc['basics']:14.2f} {acc['photo']:12.2f} {noisy:13.2f}")
        model["photo"][name] = {"inputs": ["width", "depth", "heightCm", "weightKg"], "coef": [round(float(c), 5) for c in cp]}
        model["basics"][name] = {"inputs": ["heightCm", "weightKg", "bmi"], "coef": [round(float(c), 5) for c in cb]}
        model["accuracy_cm"][name] = {k: round(v, 2) for k, v in acc.items()}

    # Neck where a shirt collar sits (the app adds half an inch for the collar size). ANSUR has
    # no neck width or depth, so it comes from the chest girth (photo) and height and weight.
    neck = cm("neckcircumference")
    Xn = np.column_stack([cm("chestcircumference"), H, W])
    model["photo"]["neck"] = {"inputs": ["chest", "heightCm", "weightKg"], "coef": [round(float(c), 5) for c in fit(Xn, neck)]}
    model["basics"]["neck"] = {"inputs": ["heightCm", "weightKg", "bmi"], "coef": [round(float(c), 5) for c in fit(np.column_stack([H, W, bmi]), neck)]}
    model["accuracy_cm"]["neck"] = {"photo": round(cv_mae(Xn, neck), 2), "basics": round(cv_mae(np.column_stack([H, W, bmi]), neck), 2)}
    print(f"{'neck':10} {'':8} {model['accuracy_cm']['neck']['basics']:14.2f} {model['accuracy_cm']['neck']['photo']:12.2f}   (from chest)")

    # Sleeve: shoulder point to wrist along the arm. The photo's shoulder-elbow-wrist joint
    # chain matches ANSUR's upper arm + forearm lengths.
    arm = cm("acromionradialelength") + cm("radialestylionlength")
    sleeve = cm("sleeveoutseam")
    Xs = np.column_stack([arm, H])
    model["lengths"]["sleeve"] = {"inputs": ["armJoints", "heightCm"], "coef": [round(float(c), 5) for c in fit(Xs, sleeve)]}
    model["basics"]["sleeve"] = {"inputs": ["heightCm", "weightKg", "bmi"], "coef": [round(float(c), 5) for c in fit(np.column_stack([H, W, bmi]), sleeve)]}
    model["accuracy_cm"]["sleeve"] = {"photo": round(cv_mae(Xs, sleeve), 2), "basics": round(cv_mae(np.column_stack([H, W, bmi]), sleeve), 2)}

    # Shoulder width: ANSUR measures bone to bone in a straight line (biacromial breadth); a
    # tailor's tape goes across the back over the shoulders, about 11% longer. The factor is a
    # starting value for the tailor-day calibration to correct.
    model["shouldersOverBack"] = 1.11
    sh = cm("biacromialbreadth")
    model["basics"]["shoulders"] = {"inputs": ["heightCm", "weightKg", "bmi"], "coef": [round(float(c), 5) for c in fit(np.column_stack([H, W, bmi]), sh)]}
    model["accuracy_cm"]["shoulders"] = {"basics": round(cv_mae(np.column_stack([H, W, bmi]), sh), 2)}

    # Inseam as the app defines it: crotch down to the ankle bone.
    ins = cm("crotchheight") - cm("lateralmalleolusheight")
    model["basics"]["inseam"] = {"inputs": ["heightCm", "weightKg", "bmi"], "coef": [round(float(c), 5) for c in fit(np.column_stack([H, W, bmi]), ins)]}
    model["accuracy_cm"]["inseam"] = {"basics": round(cv_mae(np.column_stack([H, W, bmi]), ins), 2)}
    print(f"{'inseam':10} {'':8} {model['accuracy_cm']['inseam']['basics']:14.2f}")

    # Crotch height (crotch to floor), for the inseam.
    ch = cm("crotchheight")
    model["basics"]["crotchHeight"] = {"inputs": ["heightCm", "weightKg", "bmi"], "coef": [round(float(c), 5) for c in fit(np.column_stack([H, W, bmi]), ch)]}
    model["accuracy_cm"]["crotchHeight"] = {"basics": round(cv_mae(np.column_stack([H, W, bmi]), ch), 2)}

    print(f"{'sleeve':10} {'':8} {model['accuracy_cm']['sleeve']['basics']:14.2f} {model['accuracy_cm']['sleeve']['photo']:12.2f}   (from arm joints)")
    print(f"{'shoulders':10} {'':8} {model['accuracy_cm']['shoulders']['basics']:14.2f}")
    print(f"{'crotch ht':10} {'':8} {model['accuracy_cm']['crotchHeight']['basics']:14.2f}")
    OUT.write_text("// Written by scripts/fit-body-model.py from the ANSUR II survey. Do not edit.\n"
                   "const model = " + json.dumps(model, indent=2) + ";\n\nexport default model;\n")
    print(f"\nwrote {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
