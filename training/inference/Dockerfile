FROM python:3.12-slim-bookworm

RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system tansen \
    && useradd --system --gid tansen --create-home --home-dir /home/tansen tansen

WORKDIR /opt/tansen

COPY generation /opt/tansen/generation
COPY models /opt/tansen/models
COPY inference /opt/tansen/inference
COPY tools/serve_tansen.py /opt/tansen/tools/serve_tansen.py

ENV PYTHONPATH=/opt/tansen \
    TANSEN_DEVICE=cpu \
    TANSEN_CKPT=/models/tansen-1.0.0.safetensors \
    TANSEN_HOST=0.0.0.0 \
    TANSEN_PORT=8000 \
    TANSEN_MAX_INFLIGHT=1 \
    PYTHONDONTWRITEBYTECODE=1

RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir torch==2.13.0 --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir \
        numpy==2.5.1 \
        omegaconf==2.3.1 \
        safetensors==0.8.0 \
        fastapi==0.141.1 \
        "uvicorn[standard]==0.52.4" \
    && mkdir -p /models \
    && chown -R tansen:tansen /opt/tansen /models

USER tansen

EXPOSE 8000

# Weights are mounted at /models. Do not bake secrets or checkpoints into the image.
CMD ["python", "/opt/tansen/tools/serve_tansen.py", "--host", "0.0.0.0", "--port", "8000"]
