FROM node:24-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv libglib2.0-0 libgomp1 libgl1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY requirements-ingest.txt ./
RUN python3 -m venv /opt/wiki-python && /opt/wiki-python/bin/pip install --no-cache-dir -r requirements-ingest.txt onnxruntime tokenizers
COPY --chown=node:node . .
RUN mkdir -p data /run/wiki-parser && chown node:node data /run/wiki-parser
ENV WIKI_PYTHON=/opt/wiki-python/bin/python
ENV WIKI_BIND_HOST=0.0.0.0
ENV WIKI_WORKSPACES_FILE=/app/data/workspaces.json
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD ["node","-e","fetch('http://127.0.0.1:8787/api/health').then(r=>r.json()).then(r=>{if(!r.ready)process.exitCode=1}).catch(()=>{process.exitCode=1})"]
CMD ["node","server.js"]
