import csv
from contextlib import closing
from functools import lru_cache
import io
import os
import unicodedata
from pathlib import Path
from threading import Lock
from xml.sax.saxutils import escape

import pypdfium2 as pdfium
from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import LongTable, Paragraph, SimpleDocTemplate, Spacer, TableStyle

from .errors import VertixError
from .transform_calculate import calculate

MIME = {
    'pdf':'application/pdf', 'png':'image/png', 'jpeg':'image/jpeg',
    'docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'csv':'text/csv; charset=utf-8', 'json':'application/json', 'txt':'text/plain; charset=utf-8',
}
PALETTE = {
    'invoice':'#194E83', 'receipt':'#205846', 'contract':'#252832', 'statement':'#303D69', 'report':'#873C30',
}
RENDER_LOCK = Lock()


@lru_cache(maxsize=1)
def fonts():
    windows = Path(os.environ.get('WINDIR', 'C:/Windows')) / 'Fonts'
    candidates = [
        (windows / 'arial.ttf', windows / 'arialbd.ttf'),
        (Path('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'), Path('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf')),
        (Path('/System/Library/Fonts/Supplemental/Arial.ttf'), Path('/System/Library/Fonts/Supplemental/Arial Bold.ttf')),
    ]
    for regular, bold in candidates:
        if regular.is_file() and bold.is_file():
            pdfmetrics.registerFont(TTFont('VertixBody', str(regular)))
            pdfmetrics.registerFont(TTFont('VertixBold', str(bold)))
            return 'VertixBody', 'VertixBold'
    return 'Helvetica', 'Helvetica-Bold'


def wide(draft):
    return any(len(table.columns) > 7 and table.rows for table in draft.tables)


def contents(draft):
    fields = {field.key:field for field in draft.fields}
    title = fields.get('title')
    title = title.value if title else None
    metadata = [(field.label, field.value) for field in draft.fields
                if field.key != 'title' and field.type != 'long' and not field.calculated and field.value]
    if draft.target == 'receipt' and not fields['payment_status'].value:
        metadata.append(('Payment status', 'Unconfirmed'))
    sections = [(field.label, field.value) for field in draft.fields if field.type == 'long' and field.value]
    totals = [(field.label, field.value) for field in draft.fields if field.calculated and field.value is not None]
    tables = [(table.label, table.columns, table.rows) for table in draft.tables if table.rows]
    return title, metadata, sections, totals, tables


def drafts_label(draft):
    if draft.target == 'contract':
        return 'DRAFT AGREEMENT — FOR REVIEW'
    return 'INCOMPLETE DRAFT' if draft.incomplete else ''


def display(text):
    # Plain text goes to document engines without control characters or markup.
    return ''.join(char for char in text if char in '\n\t' or (char.isprintable() and char not in '\u202e\u202d'))


def pdf_bytes(draft):
    stream = io.BytesIO()
    body_font, bold_font = fonts()
    ink = colors.HexColor('#18212C')
    accent = colors.HexColor(PALETTE[draft.target])
    paper = landscape(A4) if wide(draft) else A4
    pages = SimpleDocTemplate(stream, pagesize=paper, leftMargin=48, rightMargin=48, topMargin=58,
                              bottomMargin=54, title=draft.target.title(), pageCompression=1)
    title, metadata, sections, totals, tables = contents(draft)
    styles = {
        'label': ParagraphStyle('label', fontName=bold_font, fontSize=8, leading=11, textColor=accent, spaceAfter=8),
        'title': ParagraphStyle('title', fontName=bold_font, fontSize=25, leading=31, textColor=ink, spaceAfter=15, keepWithNext=True),
        'h2': ParagraphStyle('heading', fontName=bold_font, fontSize=13, leading=17, textColor=accent, spaceBefore=14, spaceAfter=6, keepWithNext=True),
        'body': ParagraphStyle('body', fontName=body_font, fontSize=10, leading=15, textColor=ink, spaceAfter=6),
        'cell': ParagraphStyle('cell', fontName=body_font, fontSize=9, leading=12, textColor=ink, alignment=TA_LEFT),
        'numeric': ParagraphStyle('numeric', fontName=body_font, fontSize=9, leading=12, textColor=ink, alignment=TA_RIGHT),
        'head': ParagraphStyle('head', fontName=bold_font, fontSize=8, leading=11, textColor=colors.white),
    }

    def para(text, style='body'):
        return Paragraph(escape(display(text)).replace('\n', '<br/>'), styles[style])

    story = [para(draft.target.upper(), 'label'), para(title, 'title')] if title else [para(draft.target.title(), 'title')]
    if label := drafts_label(draft):
        story.extend([para(label, 'label'), Spacer(1, 4)])
    if metadata:
        meta_rows = [[para(label, 'cell'), para(value, 'cell')] for label,value in metadata]
        meta = LongTable(meta_rows, colWidths=[pages.width * .30, pages.width * .7], splitInRow=1, hAlign='LEFT')
        meta.setStyle(TableStyle([('VALIGN',(0,0),(-1,-1),'TOP'), ('LINEBELOW',(0,0),(-1,-1),.3,colors.HexColor('#E1E5E8'))]))
        story.append(meta)
    for label, value in sections:
        story.extend([para(label, 'h2'), para(value)])
    for label, columns, rows in tables:
        story.append(para(label, 'h2'))
        matrix = [[para(col.label, 'head') for col in columns]]
        for row in rows:
            matrix.append([para(row[col.key].value or '', 'numeric' if col.type == 'decimal' else 'cell') for col in columns])
        weights = [1.45 if col.type in ('text','long') else 1 for col in columns]
        table = LongTable(matrix, colWidths=[pages.width * weight / sum(weights) for weight in weights],
                          repeatRows=1, splitInRow=1, hAlign='LEFT')
        table.setStyle(TableStyle([
            ('BACKGROUND',(0,0),(-1,0),accent), ('ROWBACKGROUNDS',(0,1),(-1,-1),[colors.white, colors.HexColor('#F3F5F6')]),
            ('VALIGN',(0,0),(-1,-1),'TOP'), ('TOPPADDING',(0,0),(-1,-1),6), ('BOTTOMPADDING',(0,0),(-1,-1),6),
            ('LINEBELOW',(0,-1),(-1,-1),.5,colors.HexColor('#DBE0E4')),
        ]))
        story.append(table)
    if totals:
        story.append(para('Totals', 'h2'))
        table = LongTable([[para(label, 'cell'), para(value, 'numeric')] for label,value in totals],
                          colWidths=[pages.width * .34, pages.width * .24], hAlign='RIGHT')
        table.setStyle(TableStyle([('LINEABOVE',(0,-1),(-1,-1),1,accent), ('BOTTOMPADDING',(0,0),(-1,-1),7)]))
        story.append(table)
    if draft.target == 'contract':
        story.extend([para('Signatures for review', 'h2'), Spacer(1, 24), para('First party   ________________________    Date   __________'),
                      Spacer(1, 30), para('Second party   _______________________    Date   __________')])
    if len(story) < 4 and not (metadata or sections or tables):
        story.append(para('This draft has no completed fields.'))

    def footer(canvas, doc):
        canvas.saveState()
        canvas.setStrokeColor(colors.HexColor('#D2D9DF'))
        canvas.line(48, 39, paper[0] - 48, 39)
        canvas.setFont(body_font, 8)
        canvas.setFillColor(ink)
        canvas.drawString(48, 25, drafts_label(draft) or draft.target.title())
        canvas.drawRightString(paper[0] - 48, 25, f'Page {doc.page}')
        canvas.restoreState()

    pages.build(story, onFirstPage=footer, onLaterPages=footer)
    return stream.getvalue()


def docx_bytes(draft):
    word = Document()
    section = word.sections[0]
    section.top_margin = Inches(.75)
    section.bottom_margin = Inches(.75)
    section.left_margin = Inches(.75)
    section.right_margin = Inches(.75)
    if wide(draft):
        section.page_width, section.page_height = section.page_height, section.page_width
    for name, size in [('Normal', 10), ('Title', 24), ('Heading 1', 14)]:
        style = word.styles[name]
        style.font.name = 'Arial'
        style.font.size = Pt(size)
        style.font.color.rgb = RGBColor.from_string(PALETTE[draft.target][1:] if name == 'Heading 1' else '18212C')
    word.styles['Normal'].paragraph_format.space_after = Pt(6)
    word.styles['Normal'].paragraph_format.line_spacing = 1.1
    title, metadata, sections, totals, tables = contents(draft)
    word.add_heading(display(title or draft.target.title()), level=0)
    if label := drafts_label(draft):
        word.add_paragraph(label).runs[0].bold = True
        section.footer.paragraphs[0].add_run(label)
    for label, value in metadata:
        line = word.add_paragraph()
        line.add_run(label + '  ').bold = True
        line.add_run(display(value))
    for label, value in sections:
        word.add_heading(label, level=1)
        word.add_paragraph(display(value))
    for label, cols, rows in tables:
        word.add_heading(label, level=1)
        table = word.add_table(rows=1, cols=len(cols))
        table.style = 'Light Shading Accent 1'
        table.rows[0]._tr.get_or_add_trPr().append(OxmlElement('w:tblHeader'))
        for cell, column in zip(table.rows[0].cells, cols):
            cell.text = display(column.label)
        for values in rows:
            row = table.add_row()
            for cell, col in zip(row.cells, cols):
                cell.text = display(values[col.key].value or '')
    if totals:
        word.add_heading('Totals', level=1)
        for label, value in totals:
            word.add_paragraph(label + '  ' + value)
    if draft.target == 'contract':
        word.add_heading('Signatures for review', level=1)
        for party in ('First party', 'Second party'):
            line = word.add_paragraph(party + '   ______________________    Date   __________')
            line.paragraph_format.space_before = Pt(29)
    page = OxmlElement('w:fldSimple')
    page.set(qn('w:instr'), 'PAGE')
    section.footer.paragraphs[0].add_run('   Page ')._r.addnext(page)
    output = io.BytesIO()
    word.save(output)
    return output.getvalue()


def safe_csv(value):
    text = '' if value is None else str(value)
    prefix = unicodedata.normalize('NFKC', text)
    for char in prefix:
        if char in '\t\r\n' or char in '=+-@':
            return "'" + text
        if not (char.isspace() or unicodedata.category(char) in {'Cc', 'Cf'}):
            break
    return text


def csv_bytes(draft):
    title, metadata, sections, totals, tables = contents(draft)
    stream = io.StringIO(newline='')
    writer = csv.writer(stream)
    writer.writerow(['Document type', 'Title', 'Status'])
    writer.writerow([draft.target, safe_csv(title), drafts_label(draft) or 'Complete'])
    writer.writerow([])
    writer.writerow(['Field', 'Value'])
    writer.writerows((safe_csv(label), safe_csv(value)) for label,value in metadata + sections + totals)
    for label, columns, rows in tables:
        writer.writerow([])
        writer.writerow([safe_csv(label)])
        writer.writerow([safe_csv(col.label) for col in columns])
        writer.writerows([safe_csv(row[col.key].value) for col in columns] for row in rows)
    return stream.getvalue().encode('utf-8-sig')


def text_bytes(draft):
    title, metadata, sections, totals, tables = contents(draft)
    lines = [title or draft.target.title()]
    if label := drafts_label(draft):
        lines.append(label)
    lines.extend(f'{name} — {value}' for name,value in metadata)
    for name,value in sections:
        lines.extend(['', name, value])
    for label,columns,rows in tables:
        lines.extend(['', label, '\t'.join(col.label for col in columns)])
        lines.extend('\t'.join((row[col.key].value or '').replace('\n',' ').replace('\t',' ') for col in columns) for row in rows)
    lines.extend(f'{name} — {value}' for name,value in totals)
    if draft.target == 'contract':
        lines.extend(['','Signatures for review','First party   ________________________','Second party   ________________________'])
    return ('\n'.join(lines) + '\n').encode('utf-8')


def export_document(payload, format, number=1):
    return render_export(calculate(payload), format, number)


def render_export(draft, format, number=1):
    if format == 'json':
        return draft.model_dump_json(indent=2).encode('utf-8')
    if format == 'csv':
        return csv_bytes(draft)
    if format == 'txt':
        return text_bytes(draft)
    if format == 'docx':
        return docx_bytes(draft)
    if not RENDER_LOCK.acquire(blocking=False):
        raise VertixError('The local renderer is busy. Retry the preview or export in a moment.', 429)
    try:
        pdf = pdf_bytes(draft)
        if format == 'pdf':
            return pdf
        with pdfium.PdfDocument(pdf) as document:
            if number > len(document):
                raise VertixError('That page is outside the generated document.', 422)
            with closing(document[number - 1]) as page:
                with closing(page.render(scale=3)) as bitmap:
                    image = bitmap.to_pil().convert('RGB')
                    output = io.BytesIO()
                    image.save(output, format.upper(), quality=94, dpi=(216,216))
                    image.close()
                    return output.getvalue()
    finally:
        RENDER_LOCK.release()
