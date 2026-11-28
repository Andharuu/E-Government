FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

RUN groupadd --system appgroup && useradd --system --gid appgroup --create-home appuser

COPY . .

RUN sed -i 's/\r$//' /app/start.sh && chmod +x /app/start.sh \
    && chown -R appuser:appgroup /app

USER appuser

EXPOSE 8000

CMD ["./start.sh"]
