FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# Install curl for container healthcheck
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

# Install lightweight backend dependencies first (better Docker layer caching)
COPY requirements-backend.txt ./
RUN pip install -r requirements-backend.txt

# Optional: install AI stack only when building a live GPU image (--build-arg WITH_AI=true)
ARG WITH_AI=false
COPY requirements-ai.txt ./
RUN if [ "$WITH_AI" = "true" ]; then \
      apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 && rm -rf /var/lib/apt/lists/* && \
      pip install torch==2.10.0+cu128 torchvision==0.25.0+cu128 --index-url https://download.pytorch.org/whl/cu128 && \
      pip install -r requirements-ai.txt; \
    fi

# Copy application code & Alembic config (model_artifacts/ & storage/ are mounted via volumes)
COPY alembic.ini ./
COPY alembic ./alembic
COPY app ./app

RUN mkdir -p /app/storage/snapshots /app/storage/clips

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -fsS http://localhost:8000/health || exit 1

# Always run --workers 1 to keep in-memory WebSocket connections & load AI models once
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
