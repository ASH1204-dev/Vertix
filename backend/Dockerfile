FROM python:3.13-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    VERTIX_MODE=online AI_PROVIDER=groq VERTIX_DATA_DIR=/tmp/vertix

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates tesseract-ocr tesseract-ocr-eng fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --create-home --uid 10001 vertix

WORKDIR /app
COPY requirements.txt requirements-hosted.txt ./
RUN python -m pip install -r requirements-hosted.txt
COPY vertix ./vertix

USER vertix
EXPOSE 10000
CMD ["sh", "-c", "exec uvicorn vertix.app:app --host 0.0.0.0 --port \"${PORT:-10000}\" --workers 1 --no-proxy-headers --no-access-log --limit-concurrency 8 --timeout-graceful-shutdown 10"]
