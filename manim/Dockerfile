# Manim Community Edition (MIT) for 3Blue1Brown-style narrated explainer animations
# (optional: compose profile "manim"). Renders on CPU without TeXLive (uses Unicode Text + shapes/axes)
# to keep the image compact and fast. Runs completely offline as a non-root user on an internal network.
FROM python:3.12-slim
WORKDIR /app
ENV PIP_NO_CACHE_DIR=1 PYTHONUNBUFFERED=1
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential pkg-config libcairo2-dev libpango1.0-dev \
      ffmpeg fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
COPY requirements.txt ./
RUN pip install -r requirements.txt
COPY server.py ./
RUN useradd --system --uid 10003 --no-create-home manim && mkdir /cache && chown manim /cache
USER manim
EXPOSE 8882
CMD ["python", "server.py"]
