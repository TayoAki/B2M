"""Records every line in src/lib/voice-lines.ts with Kokoro, an open-source (Apache-2.0) voice
model, into assets/voice/<id>.mp3, and writes src/lib/voice-clips.ts for the app.

Only new or changed lines are recorded; files for lines that no longer exist are removed.

Setup once (Python 3.10+, ffmpeg and node on the PATH):
    pip install kokoro-onnx soundfile
    download kokoro-v1.0.onnx and voices-v1.0.bin from
    https://github.com/thewh1teagle/kokoro-onnx/releases (model-files-v1.0) into a folder
Run:
    python3 scripts/make-voice.py --models <that folder> [--voice af_heart] [--speed 1.0]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "voice"
MANIFEST = ROOT / "src" / "lib" / "voice-clips.ts"


def lines() -> list[str]:
    js = "import('./src/lib/voice-lines.ts').then((m) => console.log(JSON.stringify(m.ALL_LINES)))"
    out = subprocess.run(["node", "--input-type=module", "-e", js], cwd=ROOT, capture_output=True, text=True, check=True)
    return json.loads(out.stdout.strip().splitlines()[-1])


def clip_id(text: str, voice: str, speed: float) -> str:
    return hashlib.sha1(f"{voice}|{speed}|{text}".encode()).hexdigest()[:12]


def spoken(text: str) -> str:
    # Curly apostrophes and the countdown digits, as the model reads them best.
    return text.replace("’", "'").replace("‘", "'") if text not in ("1", "2", "3") else {"1": "One.", "2": "Two.", "3": "Three."}[text]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", required=True, help="folder with kokoro-v1.0.onnx and voices-v1.0.bin")
    ap.add_argument("--voice", default="af_heart")
    ap.add_argument("--speed", type=float, default=1.0)
    a = ap.parse_args()

    import soundfile as sf
    from kokoro_onnx import Kokoro

    models = Path(a.models)
    tts = Kokoro(str(models / "kokoro-v1.0.onnx"), str(models / "voices-v1.0.bin"))
    OUT.mkdir(parents=True, exist_ok=True)
    keep, made = {}, 0
    for text in lines():
        cid = clip_id(text, a.voice, a.speed)
        mp3 = OUT / f"{cid}.mp3"
        if not mp3.exists():
            samples, rate = tts.create(spoken(text), voice=a.voice, speed=a.speed, lang="en-us")
            with tempfile.NamedTemporaryFile(suffix=".wav") as wav:
                sf.write(wav.name, samples, rate)
                subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav.name, "-ac", "1", "-b:a", "48k", str(mp3)], check=True)
            made += 1
            print(f"recorded {mp3.name}: {text[:60]}")
        keep[text] = cid
    for f in OUT.glob("*.mp3"):
        if f.stem not in keep.values():
            f.unlink()
            print(f"removed {f.name}")
    body = "".join(f"  {json.dumps(t, ensure_ascii=False)}: require('../../assets/voice/{c}.mp3'),\n" for t, c in keep.items())
    MANIFEST.write_text(
        "// Written by scripts/make-voice.py: each recorded line and its audio file. Do not edit.\n"
        f"// Voice: Kokoro {a.voice}, speed {a.speed}.\n"
        "export const CLIPS: Record<string, number> = {\n" + body + "};\n"
    )
    print(f"{len(keep)} lines, {made} newly recorded", file=sys.stderr)


if __name__ == "__main__":
    main()
