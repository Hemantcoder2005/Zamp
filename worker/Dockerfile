FROM python:3.12-slim
WORKDIR /app
COPY worker/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY worker /app/worker
COPY config /app/config
RUN useradd -u 10001 -m runner
USER runner
CMD ["python", "-m", "worker.runner"]
