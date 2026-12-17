"""Run a small reproducible synthetic extraction corpus against the local API."""

import io
import json
import os
from argparse import ArgumentParser
from dataclasses import dataclass, field
from pathlib import Path
from time import monotonic, sleep

import httpx
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

from .fixtures import INVOICE, RECEIPT, digital_pdf, raster


@dataclass
class Case:
    name: str
    content: bytes | str
    mime: str = 'text/plain'
    fields: dict = field(default_factory=dict)
    review: tuple[str, ...] = ()
    snippets: tuple[str, ...] = ()
    pages: int = 1


def pdf_image(image):
    output = io.BytesIO()
    document = canvas.Canvas(output, pagesize=(612, 792))
    document.drawImage(ImageReader(image), 0, 0, width=612, height=792)
    document.save()
    return output.getvalue()


def graded_scan():
    original = Image.open(io.BytesIO(raster(RECEIPT))).convert('L')
    reduced = original.resize((765, 975), Image.Resampling.LANCZOS)
    washed = ImageOps.colorize(reduced, '#929293', '#dad8d1').filter(ImageFilter.GaussianBlur(.6))
    tilted = washed.rotate(1.1, resample=Image.Resampling.BICUBIC, fillcolor='#dad8d1')
    return pdf_image(tilted)


def handwriting_sample():
    image = Image.new('RGB', (1150, 720), '#f7f4e9')
    path = Path('C:/Windows/Fonts/segoepr.ttf')
    font = ImageFont.truetype(str(path), 64) if path.is_file() else ImageFont.load_default(size=64)
    draw = ImageDraw.Draw(image)
    for y, text in ((80, 'Workshop note'), (206, 'Date 2026-12-16'), (376, 'Lamps due Friday')):
        draw.text((95, y), text, fill='#34305c', font=font)
    output = io.BytesIO()
    image.save(output, 'PNG')
    return output.getvalue()


def columns_pdf():
    output = io.BytesIO()
    document = canvas.Canvas(output, pagesize=(612, 792))
    document.setFont('Courier', 12)
    for x, y, text in (
        (42, 742, 'INVOICE'), (42, 704, 'Blue Alder Design'), (300, 742, 'Invoice Number: OR-9'),
        (300, 704, 'Date: 2026-12-16'), (42, 652, 'Customer: Lake Studio'), (300, 652, 'Currency: EUR'),
        (42, 420, 'Editorial services, autumn'),
        (300, 502, 'Subtotal: 120.00'), (300, 473, 'Tax: 24.00'), (300, 444, 'Total: 144.00'),
    ):
        document.drawString(x, y, text)
    document.save()
    return output.getvalue()


def corpus():
    return [
        Case('clean-digital.pdf', digital_pdf(), 'application/pdf',
             {'number': 'INV-2048', 'currency': 'USD', 'total': '103.00', 'tax': '8.00'}),
        Case('low-contrast-scan.pdf', graded_scan(), 'application/pdf',
             {'number': 'R-420', 'currency': 'USD', 'total': '25.20'}),
        Case('handwriting-style-note.png', handwriting_sample(), 'image/png',
             snippets=('Workshop note', '2026-12-16', 'Lamps due Friday')),
        Case('irregular-spacing', '  INVOICE\n\n\tInvoice Number:  IR-21\n    Currency:   GBP\n\n'
             'Total:    GBP 95.30\n\n    Date:  2026-12-16\nNote     --   Desk lamp',
             fields={'number': 'IR-21', 'date': '2026-12-16', 'currency': 'GBP', 'total': '95.30'}),
        Case('missing-fields', 'INVOICE\nInvoice Number: MF-10\nTotal: 15.00\nA workshop repair.',
             fields={'number': 'MF-10', 'total': '15.00', 'date': None}, review=('date',)),
        Case('conflicting-totals', 'INVOICE\nInvoice Number: CF-2\nCurrency: EUR\nTotal: 12.00\nTotal: 17.00',
             fields={'number': 'CF-2', 'total': None}, review=('total',)),
        Case('two-column-layout.pdf', columns_pdf(), 'application/pdf',
             {'number': 'OR-9', 'customer': 'Lake Studio', 'currency': 'EUR', 'total': '144.00'}),
        Case('mixed-currencies', 'INVOICE\nInvoice Number: MC-90\nCurrency: EUR\nSubtotal: EUR 10.00\n'
             'Tax: GBP 2.00\nTotal: EUR 12.00', fields={'number': 'MC-90', 'currency': 'EUR', 'total': '12.00'}, review=('tax',)),
        Case('page-limit.pdf', digital_pdf(INVOICE, count=25), 'application/pdf',
             {'number': 'INV-2048', 'total': '103.00'}, pages=25),
    ]


def process(client, case):
    start = monotonic()

    def elapsed():
        return round((monotonic() - start) * 1000)

    if isinstance(case.content, str):
        submission = client.post('/documents/text', json={'name': case.name, 'text': case.content})
    else:
        submission = client.post('/documents', files={'document': (case.name, case.content, case.mime)})
    submission.raise_for_status()
    upload_ms = elapsed()
    document = submission.json()['id']
    try:
        job = client.post(f'/documents/{document}/process', json={}).raise_for_status().json()['jobId']
        for _ in range(1500):
            status = client.get(f'/jobs/{job}').raise_for_status().json()
            if status['status'] == 'failed':
                return {'name': case.name, 'status': 'failed', 'reason': status['error'], 'wall_ms': elapsed()}
            if status['status'] == 'completed':
                report = client.get(f'/documents/{document}/report').raise_for_status().json()
                expected = [f'field {name}' for name, value in case.fields.items()
                            if report['data'].get(name) != value]
                expected += [f'flag {name}' for name in case.review if report['fieldStatus'].get(name) not in {'review', 'missing', 'invalid'}]
                ocr = ' '.join(' '.join(page['text'].casefold().split()) for page in report['pages'])
                expected += [f'OCR phrase {number + 1}' for number, phrase in enumerate(case.snippets)
                             if phrase.casefold() not in ocr]
                if len(report['pages']) != case.pages:
                    expected.append('page count')
                return {'name': case.name, 'status': 'completed', 'pages': len(report['pages']),
                        'sources': sorted({page['source'] for page in report['pages']}), 'misses': expected,
                        'upload_ms': upload_ms, 'inference_ms': report['inferenceMs'], 'wall_ms': elapsed()}
            sleep(.2)
        raise TimeoutError('Benchmark job did not reach a terminal state.')
    finally:
        if submission.status_code == 201:
            client.delete(f'/documents/{document}')


def verify_transformations(client):
    samples = [
        ('invoice', 'Seller: Alder Paper\nInvoice Number: Q-71\nCurrency: USD', 'invoice_number', 'Q-71'),
        ('receipt', 'Merchant: Alder Paper\nReceipt No: QR-72\nCurrency: EUR\nPayment status: paid', 'payment_status', 'Paid'),
        ('contract', 'Agreement title: Service agreement\nFirst party: Lake Studio\nSecond party: Alder Paper', 'party_a', 'Lake Studio'),
        ('statement', 'Account: Q-73\nCurrency: GBP\nOpening balance: GBP 25.00', 'account', 'Q-73'),
        ('report', 'Report title: Reading room review\nAuthor: Quinn Reed\nFindings: All four lamps work.', 'findings', 'All four lamps work.'),
    ]
    for target, text, key, expected in samples:
        upload = client.post('/documents/text', json={'name': f'Audit {target}', 'text': text}).raise_for_status()
        document = upload.json()['id']
        draft_id = None
        try:
            job = client.post(f'/documents/{document}/transform/{target}').raise_for_status().json()['jobId']
            deadline = monotonic() + 180
            while monotonic() < deadline:
                result = client.get(f'/jobs/{job}').raise_for_status().json()
                if result['status'] in {'completed', 'failed', 'cancelled'}:
                    break
                sleep(.25)
            assert result['status'] == 'completed', (target, result['status'], result.get('error'))
            draft_id = result['result']['draftId']
            record = client.get(f'/drafts/{draft_id}').raise_for_status().json()
            value = next(item for item in record['draft']['fields'] if item['key'] == key)
            assert value['value'] == expected and value['origin'] == 'extracted' and value['evidence']['page'] == 1, target
            print(json.dumps({'transformation': target, 'status': record['status'], 'verified_field': key,
                              'warnings': len(record['draft']['warnings'])}), flush=True)
        finally:
            if draft_id:
                client.delete(f'/drafts/{draft_id}', params={'revision': 1}).raise_for_status()
            if upload.status_code == 201:
                client.delete(f'/documents/{document}').raise_for_status()


if __name__ == '__main__':
    arguments = ArgumentParser()
    arguments.add_argument('cases', nargs='*')
    arguments.add_argument('--transformations', action='store_true')
    options = arguments.parse_args()
    with httpx.Client(base_url=os.environ.get('VERTIX_LIVE_CHECK_URL', 'http://127.0.0.1:8001') + '/api/v1',
                      timeout=30, trust_env=False) as http:
        if options.transformations:
            verify_transformations(http)
        if options.cases or not options.transformations:
            for fixture in corpus():
                if not options.cases or fixture.name in options.cases:
                    print(json.dumps(process(http, fixture)), flush=True)
