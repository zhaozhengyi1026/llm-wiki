"""Expand the corpus from four pinned GitHub source archives in .work/.

Only the selected Markdown/MDX files are read from the tar archives. Files are
written using names derived from the repository path, with no tar extraction.
"""
import hashlib
import html
import json
from collections import Counter
from pathlib import Path, PurePosixPath
import re
import tarfile

ROOT = Path(__file__).resolve().parent
PINNED = {
    'graphrag': ('microsoft/graphrag', 'ad2c4f33cbb2c4b981bab7c0be23613c339b7d13', 'GraphRAG', 'MIT', 'docs/'),
    'llamaindex': ('run-llama/llama_index', 'abf5e30743f8c2c46fce69c9a935091e10423fb9', 'LlamaIndex', 'MIT', 'docs/src/content/docs/framework/'),
    'ollama': ('ollama/ollama', '5823000cfc7ce4f4d30b291503eeedd0441a9510', 'Ollama', 'MIT', 'docs/'),
    'hf': ('huggingface/transformers', 'ca4581c4421db872b9d94e3bcbde7a08def16718', 'Hugging Face Transformers', 'Apache-2.0', 'docs/source/en/'),
}
LLAMA = {'optimizing', 'module_guides', 'getting_started', 'use_cases', 'understanding'}
HF = {'tasks', 'main_classes', 'quantization', 'serve-cli', 'community_integrations'}
HF_MODELS = {'bert', 't5', 'llama', 'mistral', 'gemma', 'qwen2', 'bloom', 'gpt2', 'rag', 'roberta', 'bart', 'clip', 'whisper', 'longformer', 'electra', 'distilbert', 'falcon', 'phi', 'vit', 'colpali'}
TAGS = {
    '文档导入': r'load|ingest|document|readers?|metadata|chunk|input|node_parser',
    '索引管线': r'index|pipeline|dataflow|architecture|storage|storing|persist',
    'RAG': r'rag|retrieval.augmented|knowledge.augmented',
    '检索策略': r'retriev|query|search|rerank|ranking',
    '嵌入与向量检索': r'embed|vector|dpr|semantic',
    '知识图谱': r'graph|communit|entit',
    '质量评估': r'evaluat|benchmark|metric|faithful|score|testing',
    '来源追溯': r'citat|provenance|attribution|ground|source track',
    '模型服务': r'serv|deploy|api|compatib|docker|inference|gpu|cloud|integrations|distributed',
    '成本与性能': r'performance|quantiz|memory|speed|optim|accelerat|cache|resource|profil',
    '结构化输出': r'structur|schema|tool.call|function.call|extract',
    '文本生成': r'generation|generat|causal|chat|token|decod|prompt|llm',
    '模型训练': r'train|finetun|fine.tun|peft|dataset|pretrain',
    '多模态': r'audio|speech|image|video|vision|multimodal|multi.modal|object.detect',
    '智能体': r'agent|tools|react|mcp',
}
SKIP = {'readme', 'license', 'changelog', 'changes', 'contributing', 'migration', 'release_notes'}


def eligible(key, relative):
    path = PurePosixPath(relative)
    if path.suffix not in {'.md', '.mdx'} or path.stem.lower() in SKIP:
        return False
    if key == 'llamaindex':
        return path.parts[0] in LLAMA and not relative.endswith('_migration.md')
    if key == 'hf':
        return len(path.parts) == 1 or path.parts[0] in HF or (path.parts[0] == 'model_doc' and path.stem in HF_MODELS)
    if key == 'graphrag':
        return path.parts[0] not in {'examples_notebooks', 'data', 'assets'}
    return path.parts[0] not in {'tools'}


def metadata(text, path):
    front = re.match(r'^---\s*\n(.*?)\n---\s*\n', text, re.S)
    front_title = re.search(r'^title:\s*(.+)', front[1], re.M) if front else None
    body = text[front.end():] if front else text
    body = re.sub(r'<!--.*?-->|```.*?```|~~~.*?~~~', '', body, flags=re.S)
    headings = re.findall(r'^#{1,4}\s+(.+)$', body, re.M)
    title = front_title[1] if front_title else (headings[0] if headings else '')
    title = re.sub(r'<[^>]+>|\s*\{#[^}]+\}', '', title).strip(' \r\n`#"\'')
    if not title or title.lower() in {'overview', 'introduction', 'usage pattern', 'quickstart', 'configuration', 'index', 'guide'}:
        parts = list(PurePosixPath(path).with_suffix('').parts)
        title = ' · '.join(part.replace('_', ' ').replace('-', ' ').title() for part in parts[-2:])
    paragraphs = []
    for block in re.split(r'\n\s*\n', body):
        if re.match(r'^\s*(?:[#<{]|\!\[|\| |---|import |export |:::|!!!|\[!)', block):
            continue
        cleaned = re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', block)
        cleaned = html.unescape(re.sub(r'<[^>]+>', '', cleaned)).replace('\n', ' ').strip()
        cleaned = re.sub(r'\s+', ' ', cleaned)
        if len(cleaned) >= 100 and len(re.findall(r'[a-zA-Z]{3,}', cleaned)) >= 12:
            paragraphs.append(cleaned)
    if sum(map(len, paragraphs)) < 330:
        return None
    excerpt = '\n\n'.join(paragraphs[:4])
    if len(excerpt) > 1600:
        excerpt = excerpt[:1600].rsplit(' ', 1)[0] + '…'
    return title[:99], excerpt, ' '.join(headings[:10])


def build():
    prior_projects = json.loads((ROOT / 'projects.json').read_text(encoding='utf8'))
    prior_provenance = json.loads((ROOT / 'provenance.json').read_text(encoding='utf8'))
    provenance = [item for item in prior_provenance if not item['name'].startswith('doc-')]
    projects = [item for item in prior_projects if not item['original'].startswith('doc-')]
    paths = {(item.get('repository'), item.get('path')) for item in provenance}
    digests = {item['sha256'] for item in provenance}
    titles = {item['title'].casefold() for item in projects}
    counts = Counter()
    for key, (repo, commit, label, license_name, prefix) in PINNED.items():
        archive_path = ROOT.parent / '.work' / (key + '.tar.gz')
        with tarfile.open(archive_path, 'r:gz') as archive:
            for item in archive:
                path = item.name.partition('/')[2]
                if not item.isfile() or item.size < 1250 or item.size > 300000 or not path.startswith(prefix) or (repo, path) in paths:
                    continue
                relative = path[len(prefix):]
                if not eligible(key, relative):
                    continue
                data = archive.extractfile(item).read()
                digest = hashlib.sha256(data).hexdigest()
                if digest in digests:
                    continue
                result = metadata(data.decode('utf-8-sig'), relative)
                if not result:
                    continue
                title, excerpt, headings = result
                title = f'{label} · {title}'
                if title.casefold() in titles:
                    title = f'{title[:98]} · {PurePosixPath(relative).stem[:18]}'
                if title.casefold() in titles:
                    continue
                evidence = f'{relative} {title} {headings}'.lower()
                tags = [label, *[tag for tag, pattern in TAGS.items() if re.search(pattern, evidence)][:4]]
                if len(tags) == 1:
                    tags.append('知识图谱' if key == 'graphrag' else '模型服务' if key in {'hf', 'ollama'} else 'RAG')
                name = f'doc-{key}-{hashlib.sha256(path.encode()).hexdigest()[:12]}{PurePosixPath(path).suffix}'
                url = f'https://github.com/{repo}/blob/{commit}/{path}'
                (ROOT / 'originals' / name).write_bytes(data)
                provenance.append({
                    'name': name, 'repository': repo, 'commit': commit, 'path': path, 'license': license_name,
                    'git_blob': hashlib.sha1(f'blob {len(data)}\0'.encode() + data).hexdigest(),
                    'download': f'https://raw.githubusercontent.com/{repo}/{commit}/{path}', 'url': url, 'sha256': digest,
                })
                projects.append({'title': title, 'url': url, 'tags': tags, 'summary': excerpt, 'original': name, 'excerpt': True})
                counts[label] += 1
                digests.add(digest)
                titles.add(title.casefold())
    for file, records in [('provenance.json', provenance), ('projects.json', projects)]:
        (ROOT / file).write_text(json.dumps(records, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'{len(projects) + 3} total sources; added: {dict(counts)}', flush=True)


if __name__ == '__main__':
    build()
