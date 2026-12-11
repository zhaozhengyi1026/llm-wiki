"""Layout-aware PDF import with PDF coordinate provenance."""
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from extract_document import MAX_PDF_PAGES, MAX_PDF_TEXT, pdf_region, table_rows


def convert(path):
    from docling.datamodel.base_models import ConversionStatus, InputFormat
    from docling.datamodel.pipeline_options import PdfPipelineOptions
    from docling.document_converter import DocumentConverter, PdfFormatOption
    from docling_core.types.doc import PictureItem, TableItem

    options = PdfPipelineOptions(do_ocr=True, do_table_structure=True)
    options.table_structure_options.do_cell_matching = True
    options.do_formula_enrichment = '--formulas' in sys.argv or os.getenv('WIKI_DOCLING_FORMULAS') == '1'
    options.do_picture_description = '--pictures' in sys.argv or os.getenv('WIKI_DOCLING_PICTURES') == '1'
    options.do_chart_extraction = '--charts' in sys.argv or os.getenv('WIKI_DOCLING_CHARTS') == '1'
    options.document_timeout = 600 if options.do_chart_extraction else 330
    if options.do_chart_extraction:
        chart = options.chart_extraction_options
        chart.model_spec = chart.model_spec.model_copy(update={'max_new_tokens': 384})
    converter = DocumentConverter(format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=options)})
    result = converter.convert(path, max_num_pages=MAX_PDF_PAGES, max_file_size=12 * 1024 * 1024)
    if result.status is not ConversionStatus.SUCCESS:
        raise ValueError('Incomplete layout extraction. Split the PDF into smaller sections and retry.')
    document = result.document
    buckets = {}
    tables_by_page = {}
    for item, _ in document.iterate_items():
        if not item.prov:
            continue
        kind = 'body'
        label = item.label.value
        if isinstance(item, TableItem):
            kind = 'table'
            frame = item.export_to_dataframe(doc=document)
            if not len(frame.columns):
                continue
            rows = [list(frame.columns), *frame.fillna('').values.tolist()]
            text = '\n\n'.join(table_rows(rows))
        elif isinstance(item, PictureItem):
            kind = 'figure'
            caption = item.caption_text(doc=document)
            metadata = item.meta
            description = getattr(getattr(metadata, 'description', None), 'text', '')
            chart = getattr(metadata, 'tabular_chart', None)
            rows = table_rows([[cell.text for cell in row] for row in chart.chart_data.grid]) if chart else []
            text = '\n\n'.join(filter(None, [caption, f'Model-generated figure description: {description}' if description else '',
                                            'Model-extracted chart values:\n\n' + '\n\n'.join(rows) if rows else '']))
        else:
            if label in ('page_header', 'page_footer', 'caption'):
                continue
            text = getattr(item, 'text', '')
            kind = 'formula' if label == 'formula' else 'body'
        if not text.strip():
            continue
        if kind == 'table':
            caption = item.caption_text(doc=document)
            if caption:
                text = caption + '\n\n' + text
        pages = {}
        for location in item.prov:
            page = document.pages[location.page_no]
            bounds = location.bbox.to_top_left_origin(page_height=page.size.height)
            previous = pages.get(location.page_no)
            current = (bounds.l, bounds.t, bounds.r, bounds.b)
            pages[location.page_no] = current if previous is None else (
                min(previous[0], current[0]), min(previous[1], current[1]),
                max(previous[2], current[2]), max(previous[3], current[3]))
        for number, bounds in pages.items():
            if len(pages) > 1 and kind == 'table':
                # A model-merged table may not retain page ownership per row.
                # Index it once; mark the citation as the first source region.
                if number != min(pages):
                    continue
                text = 'Table spanning PDF pages ' + ', '.join(map(str, sorted(pages))) + '\n\n' + text
            if kind == 'table' and len(pages) == 1:
                columns = tuple(str(name).strip().casefold() for name in frame.columns)
                page_height = document.pages[number].size.height
                preceding = tables_by_page.get(number - 1, [])
                same = [table for table in preceding if table[0] == columns and
                        abs(table[1][0] - bounds[0]) < 12 and abs(table[1][2] - bounds[2]) < 12
                        and table[1][3] > document.pages[number - 1].size.height * .7]
                if caption == '' and bounds[1] < page_height * .33 and len(same) == 1:
                    text = f'Table continued from PDF page {number - 1}.\n\n' + text
                tables_by_page.setdefault(number, []).append((columns, bounds))
            buckets.setdefault(number, []).append(pdf_region(kind, bounds, text.strip()))
    return '\n\n'.join(f"## PDF page {number}\n\n" + '\n\n'.join(buckets[number]) for number in sorted(buckets))


def main():
    with TemporaryDirectory(prefix='wiki-layout-') as temporary:
        path = Path(temporary) / 'document.pdf'
        path.write_bytes(sys.stdin.buffer.read(12 * 1024 * 1024 + 1))
        from contextlib import redirect_stdout
        with redirect_stdout(sys.stderr):
            result = convert(path)
    if not result:
        raise ValueError('No source text or document structure was detected.')
    if len(result.encode('utf-16-le')) // 2 > MAX_PDF_TEXT:
        raise ValueError('Extracted PDF exceeds 180,000 characters. Split it before importing.')
    sys.stdout.buffer.write(result.encode('utf-8'))


if __name__ == '__main__':
    try:
        main()
    except ImportError as error:
        sys.stderr.write(f'Layout parser dependency unavailable: {error}\n')
        sys.exit(2)
    except Exception as error:
        sys.stderr.write(f'Layout parsing failed: {error}\n')
        sys.exit(2)
