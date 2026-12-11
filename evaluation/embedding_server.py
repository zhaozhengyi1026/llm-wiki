"""Serve the evaluation's pinned multilingual MiniLM locally."""
import argparse
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

MODEL = "paraphrase-multilingual-MiniLM-L12-v2"


def serve(directory, port, host="127.0.0.1"):
    tokenizer = Tokenizer.from_file(str(directory / "tokenizer.json"))
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(directory / "onnx/model_quantized.onnx"),
                                   options, providers=["CPUExecutionProvider"])
    vocabulary_pad = tokenizer.token_to_id("<pad>")
    if vocabulary_pad is None:
        raise ValueError("The tokenizer does not define <pad>.")
    tokenizer.enable_truncation(max_length=128)
    tokenizer.enable_padding(pad_id=vocabulary_pad, pad_token="<pad>")
    fields = {item.name for item in session.get_inputs()}

    def embed(texts):
        vectors = []
        for offset in range(0, len(texts), 16):
            encoded = tokenizer.encode_batch(texts[offset:offset + 16])
            ids = np.array([item.ids for item in encoded], dtype=np.int64)
            mask = np.array([item.attention_mask for item in encoded], dtype=np.int64)
            types = np.array([item.type_ids for item in encoded], dtype=np.int64)
            inputs = {"input_ids": ids, "attention_mask": mask, "token_type_ids": types}
            hidden = session.run(None, {name: inputs[name] for name in fields})[0]
            pooled = (hidden * mask[:, :, None]).sum(axis=1) / mask.sum(axis=1)[:, None]
            normalized = pooled / np.maximum(np.linalg.norm(pooled, axis=1, keepdims=True), 1e-12)
            vectors.extend(normalized.tolist())
        return vectors

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            if self.path != "/v1/embeddings":
                self.send_error(404)
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if not 1 <= length <= 2_000_000:
                    raise ValueError("Invalid request length.")
                body = json.loads(self.rfile.read(length))
                texts = body.get("input")
                if body.get("model") != MODEL or not isinstance(texts, list) or not 1 <= len(texts) <= 48:
                    raise ValueError("Expected the evaluation model and 1 to 48 texts.")
                if any(not isinstance(text, str) or not text or len(text) > 4000 for text in texts):
                    raise ValueError("Invalid embedding inputs.")
                data = [{"index": index, "embedding": item} for index, item in enumerate(embed(texts))]
                response = json.dumps({"model": MODEL, "data": data}).encode()
            except (ValueError, TypeError, AttributeError) as error:
                self.send_error(400, str(error))
                return
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(response)))
            self.end_headers()
            self.wfile.write(response)

        def log_message(self, *args):
            pass

    with HTTPServer((host, port), Handler) as server:
        print(f"MiniLM listening on http://{host}:{port}/v1", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--directory", type=Path, default=Path("data/minilm"))
    parser.add_argument("--port", type=int, default=8789)
    parser.add_argument("--host", choices=["127.0.0.1", "0.0.0.0"], default="127.0.0.1")
    args = parser.parse_args()
    serve(args.directory, args.port, args.host)
