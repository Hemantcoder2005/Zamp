FROM node:24-bookworm-slim AS build
WORKDIR /app/web
COPY web/package*.json ./
RUN npm install --ignore-scripts --no-audit --no-fund
COPY web .
RUN npm run build
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv && rm -rf /var/lib/apt/lists/* && python3 -m venv /opt/pdf && /opt/pdf/bin/pip install --no-cache-dir PyMuPDF==1.26.6 Pillow==12.0.0
WORKDIR /app/web
ENV NODE_ENV=production PYTHON_BIN=/opt/pdf/bin/python
COPY --from=build --chown=node:node /app/web ./
COPY worker/upload_inspect.py /app/worker/upload_inspect.py
COPY db /app/db
COPY config /app/config
USER node
EXPOSE 3000
CMD ["npm", "start"]
