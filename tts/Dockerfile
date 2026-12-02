# Kokoro-82M speech for "Listen" (optional: compose profile "tts"). Everything is fetched while the image is built;
# the service then runs offline, as a non-root user, reachable only from the backend. For an NVIDIA graphics card,
# build with --build-arg TORCH_INDEX=https://download.pytorch.org/whl/cu126 (a bigger image; see the README).
FROM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016
RUN apt-get update && apt-get install -y --no-install-recommends espeak-ng && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV PIP_NO_CACHE_DIR=1 PYTHONUNBUFFERED=1 HF_HOME=/opt/hf
ARG TORCH_INDEX=https://download.pytorch.org/whl/cpu
COPY requirements.txt constraints.txt ./
RUN pip install --index-url "$TORCH_INDEX" torch==2.6.0 && pip install -r requirements.txt -c constraints.txt
# The model, the six voices and misaki's English model, fetched now (and a sentence spoken, to be sure).
COPY voices.py fetch.py ./
RUN python fetch.py && chmod -R a+rX /opt/hf
COPY server.py .
RUN useradd --system --uid 10001 --no-create-home tts && mkdir /cache && chown tts /cache
USER tts
ENV HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1
EXPOSE 8880
CMD ["python", "server.py"]
