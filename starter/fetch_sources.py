"""Fetch original files and verify them against the bundled provenance manifest."""
import argparse
import concurrent.futures
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
ORIGINALS = ROOT / 'originals'
MANIFEST = ROOT / 'provenance.json'


def get_file(item, verify_only):
    destination = ORIGINALS / item['name']
    if verify_only and item.get('bundled') is False and not destination.exists():
        return None
    if not verify_only and not destination.exists():
        temporary = destination.with_suffix('.download')
        subprocess.run([
            'curl.exe' if os.name == 'nt' else 'curl', '--silent', '--show-error', '--fail',
            '--location', '--retry', '2', '--max-time', '35', item['download'], '--output', str(temporary)
        ], check=True)
        temporary.replace(destination)
    data = destination.read_bytes()
    if data.startswith(b'%PDF-') != (destination.suffix == '.pdf') or not data:
        raise ValueError(f'Unexpected file format: {destination.name}')
    if 'git_blob' in item:
        prefix = f'blob {len(data)}\0'.encode('ascii')
        if hashlib.sha1(prefix + data).hexdigest() != item['git_blob']:
            raise ValueError(f'Git blob mismatch: {destination.name}')
    digest = hashlib.sha256(data).hexdigest()
    if item.get('sha256') != digest:
        raise ValueError(f'SHA-256 mismatch: {destination.name}')
    return destination.name


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--verify-only', action='store_true')
    parser.add_argument('--extract-rag', action='store_true', help='Extract RAG paper text using pypdf')
    options = parser.parse_args()
    records = json.loads(MANIFEST.read_text(encoding='utf-8'))
    ORIGINALS.mkdir(exist_ok=True)
    verified = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as executor:
        for name in executor.map(lambda item: get_file(item, options.verify_only), records):
            if name:
                verified += 1
                print(f'OK {name}')
    print(f'Verified {verified} archived files; {len(records) - verified} optional files absent.')
    if options.extract_rag:
        try:
            from pypdf import PdfReader
        except ImportError:
            sys.exit('Install pypdf to extract the RAG paper: python -m pip install pypdf')
        pages = PdfReader(ORIGINALS / 'rag.pdf').pages
        text_directory = ROOT / 'text'
        text_directory.mkdir(exist_ok=True)
        result = '\n\n'.join(f'## PDF page {number}\n\n{(page.extract_text() or "").strip()}' for number, page in enumerate(pages, 1))
        (text_directory / 'rag.txt').write_text(result + '\n', encoding='utf-8')


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, subprocess.SubprocessError) as problem:
        sys.exit(str(problem))
