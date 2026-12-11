"""Extract bounded, page-aware text from an uploaded document."""
import csv
import json
from contextlib import redirect_stdout
import io
from html.parser import HTMLParser
from pathlib import PurePath
import re
import sys
import zipfile
import xml.etree.ElementTree as ET

MAX_TEXT = 60000
MAX_PDF_TEXT = 180000
MAX_PDF_PAGES = 120
MAX_OCR_PAGES = 24


class PageText(HTMLParser):
    ignored = {'head', 'script', 'style', 'nav', 'noscript', 'footer'}
    blocks = {'p', 'div', 'article', 'section', 'main', 'li', 'br', 'h1', 'h2', 'h3', 'tr'}

    def __init__(self):
        super().__init__()
        self.skip = []
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag in self.ignored:
            self.skip.append(tag)
        elif not self.skip and tag in self.blocks:
            self.parts.append('\n')

    def handle_endtag(self, tag):
        if self.skip and tag == self.skip[-1]:
            self.skip.pop()
        elif not self.skip and tag in self.blocks:
            self.parts.append('\n')

    def handle_data(self, data):
        if not self.skip and data.strip():
            self.parts.append(data.strip() + ' ')


def recognized_lines(engine, image):
    result, _ = engine(image)
    return '\n'.join(row[1] for row in result or [] if row[2] >= .4)


def ocr_engine():
    from rapidocr_onnxruntime import RapidOCR
    return RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1)


def table_rows(rows):
    rows = [[' '.join(str(cell).split()) if cell is not None else '' for cell in row] for row in rows]
    if not rows:
        return []
    header = rows[0]
    return [f'Row {number}: ' + ' | '.join(
        f'{(header[index] if index < len(header) else "") or f"Column {index + 1}"}: {cell}'
        for index, cell in enumerate(row) if cell
    ) for number, row in enumerate(rows[1:], 2) if any(row)]


def pdf_region(kind, rect, text):
    bounds = ' '.join(f'{value:.2f}' for value in rect)
    return f'<!-- wiki-region {kind} {bounds} -->\n{text}'


def pdf_tables(page, blocks):
    import fitz
    drawings = page.get_drawings()
    grids = page.find_tables(paths=drawings, strategy='lines_strict').tables
    grid_bounds = [fitz.Rect(table.bbox) for table in grids]
    rules = {}
    for drawing in drawings:
        for item in drawing['items']:
            if item[0] != 'l':
                continue
            start, end = item[1:]
            x0, x1 = sorted([start.x, end.x])
            if abs(start.y - end.y) < .5 and x1 - x0 >= 60:
                rules.setdefault((round(x0 / 3), round(x1 / 3)), []).append((x0, x1, start.y))

    def capture(table, inferred):
        cells = table.extract()
        bbox = fitz.Rect(table.bbox)
        if table.header.external and not inferred:
            cells.insert(0, table.header.names)
            bbox |= fitz.Rect(table.header.bbox)
        return table.col_count, bbox, cells, inferred

    candidates = [capture(table, False) for table in grids]
    for edges in rules.values():
        heights = sorted({round(edge[2], 1) for edge in edges})
        if len(heights) < 3 or not 20 <= heights[-1] - heights[0] <= page.cropbox.height * .6:
            continue
        clip = fitz.Rect(min(edge[0] for edge in edges) - 2, heights[0] - 1,
                         max(edge[1] for edge in edges) + 2, heights[-1] + 1)
        if any((clip & bounds).get_area() > clip.get_area() * .4 for bounds in grid_bounds):
            continue
        tables = page.find_tables(clip=clip, paths=drawings, strategy='text', min_words_vertical=2).tables
        candidates.extend(capture(table, True) for table in tables)

    result = []
    for width, bbox, cells, inferred in candidates:
        if len(cells) < 2 or not 2 <= width <= 20:
            continue
        if sum(bool(cell and cell.strip()) for cell in cells[0]) * 2 < width:
            continue
        if inferred:
            data = [row for row in cells[1:] if sum(bool(cell and cell.strip()) for cell in row) >= 2]
            if len(data) < 2 or sum(bool(cell and re.fullmatch(r'-?\d+(?:\.\d+)?[%*]?', cell.strip())) for cell in data[0]) < 2:
                continue
        rows = table_rows(cells)
        if not rows:
            continue
        captions = [(rect, text) for rect, text in blocks if text.lower().startswith(('table ', '表 ')) and
                    0 <= bbox.y0 - rect.y1 <= 55 and rect.x0 < bbox.x1 and rect.x1 > bbox.x0]
        if captions:
            rect, caption = min(captions, key=lambda item: bbox.y0 - item[0].y1)
            bbox |= rect
            rows.insert(0, caption)
        result.append((bbox, '\n\n'.join(rows)))
    return result


def page_layout(page):
    import fitz
    mid = page.cropbox.width / 2
    gutter = page.cropbox.width * .012

    def side(rect):
        if rect.x1 <= mid - gutter:
            return -1
        if rect.x0 >= mid + gutter:
            return 1
        return 0

    blocks = []
    for block in page.get_text('dict', flags=fitz.TEXTFLAGS_DICT & ~fitz.TEXT_PRESERVE_IMAGES)['blocks']:
        lines = [(fitz.Rect(line['bbox']), ''.join(span['text'] for span in line['spans']).strip())
                 for line in block.get('lines', [])]
        lines = [(rect, text) for rect, text in lines if text]
        rect = fitz.Rect(block['bbox'])
        sides = {side(line_rect) for line_rect, _ in lines}
        if {-1, 1} <= sides:
            blocks.extend(lines)
        elif lines:
            blocks.append((rect, '\n'.join(text for _, text in lines)))
    tables = pdf_tables(page, blocks)
    blocks = [(rect, text) for rect, text in blocks if not any(
        (bbox & rect).get_area() >= rect.get_area() * .8 for bbox, _ in tables)]
    items = [(rect, text, 'body') for rect, text in blocks] + [
        (rect, text, 'table') for rect, text in tables]
    def ordered(group):
        return sorted(group, key=lambda item: (item[0].y0, item[0].x0))

    def render(group, is_column=False):
        result, body, bounds = [], [], fitz.Rect()
        for rect, text, kind in ordered(group):
            if kind == 'table':
                if body:
                    result.append(pdf_region('column' if is_column else 'body', bounds, '\n\n'.join(body)))
                    body, bounds = [], fitz.Rect()
                result.append(pdf_region('table', rect, text))
            else:
                bounds |= rect
                body.append(text)
        if body:
            result.append(pdf_region('column' if is_column else 'body', bounds, '\n\n'.join(body)))
        return result

    def band(group):
        left = [item for item in group if side(item[0]) == -1]
        right = [item for item in group if side(item[0]) == 1]
        if left and right:
            overlap = min(max(item[0].y1 for item in left), max(item[0].y1 for item in right)) - max(
                min(item[0].y0 for item in left), min(item[0].y0 for item in right))
            if overlap >= 10:
                return render(left, True) + render(right, True)
        return render(group)

    result, strip = [], []
    for item in ordered(items):
        if side(item[0]):
            strip.append(item)
        else:
            result.extend(band(strip))
            result.extend(render([item]))
            strip = []
    return '\n\n'.join(result + band(strip))


def from_pdf(data):
    import fitz
    result, ocr, engine = [], 0, None
    with fitz.open(stream=data, filetype='pdf') as document:
        if document.needs_pass:
            raise ValueError('The PDF is password protected.')
        if len(document) > MAX_PDF_PAGES:
            raise ValueError('Split PDFs larger than 120 pages before importing.')
        for number, page in enumerate(document, 1):
            text = page.get_text(sort=True).strip()
            if len(text) < 20 and page.get_images():
                ocr += 1
                if ocr > MAX_OCR_PAGES:
                    raise ValueError('Split scanned PDFs larger than 24 pages before importing.')
                if engine is None:
                    engine = ocr_engine()
                zoom = min(2.2, 2400 / max(page.rect.width, page.rect.height, 1))
                png = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False).tobytes('png')
                text = '\n'.join(filter(None, [text, recognized_lines(engine, png)]))
            elif text:
                text = page_layout(page) or text
            if text:
                result.append(f'## PDF page {number}\n\n{text}')
    return '\n\n'.join(result)


def crop_pdf(data, number, bounds):
    import fitz
    with fitz.open(stream=data, filetype='pdf') as document:
        if not 1 <= number <= len(document) or document.needs_pass:
            raise ValueError('The PDF page is unavailable.')
        page = document[number - 1]
        rect = fitz.Rect(bounds) + (-3, -3, 3, 3)
        clip = rect * page.rotation_matrix & page.rect
        if clip.is_empty:
            raise ValueError('The PDF region is empty.')
        zoom = min(2, 1600 / max(clip.width, clip.height))
        return page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), clip=clip, alpha=False).tobytes('png')


def from_office(data, suffix):
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        members = archive.infolist()
        if len(members) > 4000 or sum(item.file_size for item in members) > 80_000_000:
            raise ValueError('The expanded Office document is too large.')
        if suffix == '.xlsx':
            from openpyxl import load_workbook
            workbook = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
            try:
                result, cells = [], 0
                for sheet in workbook:
                    result.append(f'## {sheet.title}')
                    for row in sheet.iter_rows(values_only=True):
                        cells += len(row)
                        if cells > 100_000:
                            raise ValueError('Split the workbook before importing.')
                        if any(value is not None for value in row):
                            result.append(' | '.join('' if value is None else str(value) for value in row))
                return '\n'.join(result)
            finally:
                workbook.close()
        if suffix == '.docx':
            tree = ET.fromstring(archive.read('word/document.xml'))
            namespace = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
            body = tree.find(namespace + 'body')
            if body is None:
                return ''
            result = []
            for part in body:
                if part.tag == namespace + 'tbl':
                    for row in part.findall(namespace + 'tr'):
                        result.append(' | '.join(''.join(t.text or '' for t in cell.iter(namespace + 't')) for cell in row.findall(namespace + 'tc')))
                else:
                    result.append(''.join(item.text or '' for item in part.iter(namespace + 't')))
            return '\n\n'.join(line for line in result if line.strip())
        result = []
        slides = [item.filename for item in members if item.filename.startswith('ppt/slides/slide') and item.filename.endswith('.xml')]
        slides.sort(key=lambda name: int(PurePath(name).stem.removeprefix('slide')))
        for number, name in enumerate(slides, 1):
            tree = ET.fromstring(archive.read(name))
            text = '\n'.join(item.text or '' for item in tree.iter('{http://schemas.openxmlformats.org/drawingml/2006/main}t'))
            if text.strip():
                result.append(f'## Slide {number}\n\n{text}')
        return '\n\n'.join(result)


def extract(suffix, data):
    if suffix == '.pdf':
        return from_pdf(data)
    if suffix in {'.docx', '.pptx', '.xlsx'}:
        return from_office(data, suffix)
    if suffix in {'.png', '.jpeg', '.jpg', '.webp'}:
        from PIL import Image
        with Image.open(io.BytesIO(data)) as image:
            if image.width * image.height > 25_000_000:
                raise ValueError('The image is larger than 25 megapixels.')
        return recognized_lines(ocr_engine(), data)
    text = data.decode('utf-8-sig')
    if suffix == '.html':
        parser = PageText()
        parser.feed(text)
        return '\n\n'.join(line.strip() for line in ''.join(parser.parts).splitlines() if line.strip())
    if suffix == '.csv':
        return '\n'.join(' | '.join(row) for row in csv.reader(io.StringIO(text)))
    return text


def read_feed(data):
    if b'<!DOCTYPE' in data.upper() or b'<!ENTITY' in data.upper() or len(data) > 2_000_000:
        raise ValueError('Unsupported XML feed.')
    root = ET.fromstring(data)
    entries = root.findall('.//item') if root.tag == 'rss' else root.findall('{http://www.w3.org/2005/Atom}entry')
    if not entries and root.tag not in ('rss', '{http://www.w3.org/2005/Atom}feed'):
        raise ValueError('This address did not return an RSS or Atom feed.')
    rows = []
    for entry in entries[:25]:
        fields = {child.tag.rsplit('}', 1)[-1]: child for child in entry if child.tag.rsplit('}', 1)[-1] != 'link'}
        links = [child.attrib.get('href') or child.text for child in entry
                 if child.tag.rsplit('}', 1)[-1] == 'link' and child.attrib.get('rel', 'alternate') == 'alternate']
        def field(*names):
            node = next((fields[name] for name in names if name in fields), None)
            return ''.join(node.itertext()).strip() if node is not None else ''
        html = PageText()
        html.feed(field('description', 'summary', 'content'))
        rows.append({'title': field('title')[:200], 'url': next((link for link in links if link), '')[:1000],
                     'published': field('pubDate', 'published', 'updated')[:100],
                     'summary': ' '.join(''.join(html.parts).split())[:800]})
    return json.dumps(rows, ensure_ascii=False).encode('utf-8')


if __name__ == '__main__':
    try:
        data = sys.stdin.buffer.read()
        if sys.argv[1] == '--crop':
            sys.stdout.buffer.write(crop_pdf(data, int(sys.argv[2]), [float(value) for value in sys.argv[3:]]))
        elif sys.argv[1] == '--feed':
            sys.stdout.buffer.write(read_feed(data))
        else:
            with redirect_stdout(sys.stderr):
                result = extract(sys.argv[1], data).strip()
            if not result:
                raise ValueError('No readable text was found.')
            limit = MAX_PDF_TEXT if sys.argv[1] == '.pdf' else MAX_TEXT
            if len(result.encode('utf-16-le')) // 2 > limit:
                raise ValueError(f'Extracted text is over {limit:,} characters. Split the source before import.')
            sys.stdout.buffer.write(result.encode('utf-8'))
    except ImportError:
        sys.stderr.write('Document extraction dependencies are missing. Install requirements-ingest.txt.\n')
        sys.exit(2)
    except (ValueError, UnicodeError, KeyError, zipfile.BadZipFile, ET.ParseError) as error:
        sys.stderr.write(f'{error}\n')
        sys.exit(2)
