# Depth Anything V2 Small (ONNX, Apache-2.0) for Learning with AI's "View in 3D" depth explorer
# (optional: compose profile "depth"). Model weights are downloaded during docker build; at runtime
# the container runs completely offline as a non-root user on an internal network, with no GPU needed.
FROM python:3.12-slim
WORKDIR /app
ENV PIP_NO_CACHE_DIR=1 PYTHONUNBUFFERED=1 HF_HOME=/opt/hf
COPY requirements.txt ./
RUN pip install -r requirements.txt
COPY fetch.py ./
RUN python fetch.py && chmod -R a+rX /opt/hf
COPY server.py ./
RUN useradd --system --uid 10002 --no-create-home depth && mkdir /cache && chown depth /cache
USER depth
ENV HF_HUB_OFFLINE=1
EXPOSE 8881
CMD ["python", "server.py"]
