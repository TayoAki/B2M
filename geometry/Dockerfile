# Nyoni Couture geometry service: MediaPipe pose landmarks and person mask.
FROM python:3.13-slim

# MediaPipe needs EGL/GLES even on CPU; OpenCV needs libGL and glib.
RUN apt-get update \
 && apt-get install -y --no-install-recommends libegl1 libgles2 libgl1 libglib2.0-0 curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# The high-accuracy pose model (~30 MB), fetched at build time rather than kept in git.
RUN curl -fsSL -o pose_landmarker_heavy.task \
  https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task

COPY measure.py app.py calibration.json test_measure.py ./
# Fail the build if the measurement maths is broken.
RUN python -m unittest -q test_measure

ENV PYTHONUNBUFFERED=1
CMD ["python", "app.py"]
