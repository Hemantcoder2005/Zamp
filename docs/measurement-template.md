# Scanned invoice deployment measurement

Status: NOT RUN. The 1 CPU / 2 GB VPS and hosted PaddleOCR endpoint remain unverified.

| Item | Measured value |
| --- | --- |
| Date / deployment / image digests | |
| Host CPU / RAM / available memory before run | |
| Run ID / configuration digest | |
| Original upload bytes / page count | |
| OCR host and verified model identifier | |
| Jev provider and exact model ID | |
| Peak web / worker / PostgreSQL / Redis / MinIO memory | |
| Total host peak / swap / OOM events | |
| End-to-end wall time | |
| OCR request latency / quality retries / skipped pages | |
| Final readiness / content gaps / search evidence checked | |
| Resource CSV / run JSON artifact paths | |

On Linux cgroup v2, inspect each owned container's high-water mark after the test:

```sh
for container in $(docker ps -q --filter label=com.docker.compose.project=invoice-workspace); do
  docker inspect --format '{{.Name}}' "$container"
  docker exec "$container" cat /sys/fs/cgroup/memory.peak
done
```

`memory.peak` is a container lifetime peak; record whether it includes startup or other runs. For request timing, use stage timestamps and run started_at/finished_at, and correlate external request logs without recording invoice text or credentials. Stop the measurement logger with Ctrl-C. Do not replace this template's status with a success claim until real measurements are recorded.
