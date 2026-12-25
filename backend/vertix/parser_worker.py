import json
import logging
import math
import os
import re
import sys
import warnings
from contextlib import closing
from pathlib import Path

import pdfplumber
import pypdfium2 as pdfium
import pytesseract
from PIL import Image, ImageFilter, ImageOps
from pypdf import PdfReader, overwrite_configuration

from .errors import VertixError

logging.disable(logging.CRITICAL)
os.environ.setdefault('OMP_THREAD_LIMIT', '2')


def message(**values):
    print(json.dumps(values, ensure_ascii=False), flush=True)


def usable(text: str) -> bool:
    return sum(char.isalnum() for char in text) >= 15 and '\ufffd' not in text and len(text.split()) >= 3


def recognize(image: Image.Image, settings: dict) -> str:
    if not settings['tesseract']:
        raise VertixError('This document needs OCR. Set VERTIX_TESSERACT_PATH to your Tesseract executable.')
    pytesseract.pytesseract.tesseract_cmd = settings['tesseract']
    oriented = ImageOps.exif_transpose(image)
    if 'A' in oriented.getbands():
        base = Image.new('RGBA', oriented.size, 'white')
        base.alpha_composite(oriented.convert('RGBA'))
        oriented = base
    gray = ImageOps.autocontrast(ImageOps.grayscale(oriented))
    if max(gray.size) > 3000:
        gray.thumbnail((3000, 3000), Image.Resampling.LANCZOS)
    if min(gray.size) >= 700:
        gray = gray.filter(ImageFilter.MedianFilter(3))
    try:
        options = {'lang': settings['ocr_language'], 'timeout': settings['ocr_timeout']}
        text = pytesseract.image_to_string(gray, config='--psm 3', **options).strip()
        row_heading = r'\b(?:qty|quantity)\b.*\bunit price\b.*\bamount\b'
        if re.search(r'(?im)^\s*amount\s*$', text) and not re.search(row_heading, text, re.I):
            try:
                row_text = pytesseract.image_to_string(gray, config='--psm 6', **options).strip()
                if re.search(row_heading, row_text, re.I):
                    return row_text
            except RuntimeError:
                pass
        return text
    except pytesseract.TesseractNotFoundError:
        raise VertixError('Tesseract could not start. Check the configured OCR executable.') from None
    except pytesseract.TesseractError:
        raise VertixError('Tesseract could not read this page. Check the configured OCR language and image quality.') from None
    except RuntimeError:
        raise VertixError('OCR timed out on a page. Try a smaller scan or a clearer image.') from None


def page_tables(plumber, index: int) -> list:
    if not plumber:
        return []
    try:
        page = plumber.pages[index]
        try:
            if len(page.edges) > 500 or len(page.chars) > 8000:
                return []
            tables = page.extract_tables()
            return [[[cell[:100] if cell else None for cell in row[:10]] for row in table[:12]] for table in tables[:2]]
        finally:
            page.close()
    except Exception:
        return []


def pdf_pages(path: Path, settings: dict, inspect_only: bool) -> list[dict]:
    with pdfium.PdfDocument(path) as document:
        count = len(document)
        if not 1 <= count <= settings['max_pages']:
            raise VertixError(f"PDFs must have between 1 and {settings['max_pages']} pages.")
        if inspect_only:
            return []
        stream_limit = 4 * 1024 * 1024
        overwrite_configuration(zlib_maximum_output_length=stream_limit, lzw_maximum_output_length=stream_limit,
                                brotli_maximum_output_length=stream_limit, run_length_maximum_output_length=stream_limit,
                                array_based_stream_maximum_output_length=stream_limit, stream_parsing_work_maximum_count=250_000)
        with path.open('rb') as stream:
            reader = PdfReader(stream, xref_stream_maximum_entries=100_000, xref_rebuild_maximum_entries=100_000)
            if reader.is_encrypted:
                raise VertixError('Password-protected PDFs must be unlocked before uploading.')
            layers = []
            for index in range(count):
                page = reader.pages[index]
                contents = page.get_contents()
                if contents and len(contents.get_data()) > stream_limit:
                    raise VertixError('A PDF page has an excessively complex text layer.')
                layers.append(page.extract_text(extraction_mode='layout').strip())
                if sum(map(len, layers)) > settings['max_text_chars']:
                    raise VertixError('This document contains too much text. Split it into smaller documents.')
        try:
            plumber = pdfplumber.open(path) if any(usable(layer) for layer in layers) else None
        except Exception:
            plumber = None
        try:
            result, table_budget = [], 24_000
            for index, text in enumerate(layers):
                tables = []
                source = 'pdf_text'
                stage = 'Parse' if usable(text) else 'OCR'
                message(event={'stage': stage, 'progress': 12 + (index * 32 // count), 'message': f'{stage} page {index + 1} of {count}.'})
                if stage == 'Parse' and table_budget > 0:
                    tables = page_tables(plumber, index)
                    table_budget -= sum(len(cell or '') for table in tables for row in table for cell in row)
                elif stage == 'OCR':
                    source = 'ocr'
                    with closing(document[index]) as rendered:
                        width, height = rendered.get_size()
                        if min(width, height) <= 0 or not all(map(math.isfinite, (width, height))):
                            raise VertixError('A PDF page has invalid dimensions.')
                        target = min(3.0, 3000 / max(width, height), math.sqrt(settings['max_image_pixels'] / (width * height)))
                        with closing(rendered.render(scale=target)) as bitmap:
                            with bitmap.to_pil() as image:
                                ocr_text = recognize(image, settings)
                        if ocr_text:
                            text = ocr_text
                result.append({'page': index + 1, 'text': text, 'source': source, 'tables': tables})
                if sum(len(page['text']) for page in result) > settings['max_text_chars']:
                    raise VertixError('This document contains too much text. Split it into smaller documents.')
            return result
        finally:
            if plumber:
                plumber.close()


def study_pages(path: Path, settings: dict) -> list[dict]:
    """Keep only compact text. Close each PDFium page, bitmap and PIL view before advancing."""
    pages, used = [], 0
    with pdfium.PdfDocument(path) as doc, path.open('rb') as stream:
        fallback = None
        if not 1 <= len(doc) <= settings['max_pages']:
            raise VertixError(f"Presentation Studio accepts up to {settings['max_pages']} pages.")
        for i in range(len(doc)):
            with closing(doc[i]) as page:
                with closing(page.get_textpage()) as layer:
                    text = layer.get_text_bounded().replace('\r', '').strip()
                source = 'pdf_text'
                if not text and not any(page.get_objects()):
                    # Some writers inline the page's content stream. PDFium reports an
                    # empty page for these files, even though the text layer is readable.
                    if fallback is None:
                        overwrite_configuration(zlib_maximum_output_length=4194304,
                                                array_based_stream_maximum_output_length=4194304,
                                                stream_parsing_work_maximum_count=250000)
                        fallback = PdfReader(stream, xref_stream_maximum_entries=100000,
                                             xref_rebuild_maximum_entries=100000)
                    text = fallback.pages[i].extract_text().strip()
                if not usable(text) and (not text or '\ufffd' in text or any(
                        obj.type == pdfium.raw.FPDF_PAGEOBJ_IMAGE for obj in page.get_objects())):
                    width, height = page.get_size()
                    if not all(math.isfinite(d) and d > 0 for d in (width, height)):
                        raise VertixError('Invalid PDF page dimensions.')
                    scale = min(3, 2400/max(width, height), math.sqrt(min(settings['max_image_pixels'], 4000000)/(width*height)))
                    with closing(page.render(scale=scale, grayscale=True)) as bitmap:
                        with bitmap.to_pil() as image:
                            scanned = recognize(image, settings)
                    if scanned:
                        text, source = scanned, 'ocr'
                used += len(text)
                if used > settings['max_text_chars']:
                    raise VertixError('Source exceeds 140,000 characters. Split the PDF into chapters.')
                pages.append({'page': i+1, 'text': text, 'source': source})
    return pages


def parse(operation: str, path: Path, mime: str, settings: dict) -> list[dict]:
    if operation == 'study' and mime == 'application/pdf':
        return study_pages(path, settings)
    if mime == 'application/pdf':
        return pdf_pages(path, settings, operation == 'inspect')
    if mime == 'text/plain':
        return [{'page': 1, 'text': path.read_text(encoding='utf-8-sig'), 'source': 'pasted'}]
    Image.MAX_IMAGE_PIXELS = settings['max_image_pixels']
    warnings.simplefilter('error', Image.DecompressionBombWarning)
    with Image.open(path) as image:
        if image.format != {'image/png': 'PNG', 'image/jpeg': 'JPEG'}.get(mime):
            raise VertixError('The image content does not match its format.')
        if getattr(image, 'n_frames', 1) != 1:
            raise VertixError('Upload a single-frame image.')
        if operation == 'inspect':
            if image.format == 'JPEG':
                image.load()
            else:
                image.verify()
            return []
        message(event={'stage': 'OCR', 'progress': 24, 'message': 'Reading the image with Tesseract.'})
        text = recognize(image, settings)
        if len(text) > settings['max_text_chars']:
            raise VertixError('The image contains too much text. Split it into smaller images.')
        return [{'page': 1, 'text': text, 'source': 'ocr'}]


if __name__ == '__main__':
    if os.name == 'posix' and os.environ.get('VERTIX_PARSER_MAX_MEMORY'):
        import resource
        limit = int(os.environ['VERTIX_PARSER_MAX_MEMORY'])
        resource.setrlimit(resource.RLIMIT_AS, (limit, limit))
    action, filename, media, options = sys.argv[1:]
    try:
        message(pages=parse(action, Path(filename), media, json.loads(options)))
    except VertixError as error:
        message(error=str(error))
    except (Image.DecompressionBombWarning, Image.DecompressionBombError, MemoryError):
        message(error='The document is too large or complex to decode safely.')
    except Exception:
        message(error='The document could not be read. It may be damaged, incomplete, or password protected.')
