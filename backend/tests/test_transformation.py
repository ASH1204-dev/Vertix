import asyncio
import io

import pytest
from docx import Document
from PIL import Image
from pypdf import PdfReader

from vertix.config import Settings
from vertix.errors import VertixError
from vertix.parsing import file_type
from vertix.schemas import Page
from vertix.transform_calculate import calculate
from vertix.transform_export import export_document
from vertix.transform_extract import model_shape, transform
from vertix.transform_types import Draft, FieldDefinition, Value, blank


def manual(value):
    return Value(value=value, origin='manual')


def set_values(draft, **values):
    for field in draft.fields:
        if field.key in values:
            field.value, field.origin = values[field.key], 'manual'
    return draft


def values(draft):
    return {field.key:field.value for field in draft.fields}


def test_invoice_calculations_respect_precision_discount_and_incomplete_values():
    draft = set_values(blank('invoice'), currency='USD', discount_rate='10', tax_rate='7.5')
    draft.tables[0].rows = [{'description':manual('Sample item'), 'quantity':manual('3'), 'unit_price':manual('USD 1.005')}]
    assert {key:value for key,value in values(calculate(draft)).items() if key in {'subtotal','discount','tax','total'}} == {
        'subtotal':'3.02', 'discount':'0.30', 'tax':'0.20', 'total':'2.92',
    }
    draft.tables[0].rows.append({'description':manual('Unknown price'), 'quantity':manual('1')})
    assert values(calculate(draft))['total'] is None
    draft.tables[0].rows[1]['unit_price'] = manual('EUR 20')
    calculated = calculate(draft)
    assert values(calculated)['subtotal'] is None
    assert any('different currency' in finding.message for finding in calculated.findings)


def test_statement_closing_balance_needs_opening_and_all_debits_or_credits():
    draft = set_values(blank('statement'), currency='JPY', opening_balance='100')
    draft.tables[0].rows = [
        {'description':manual('Deposit'), 'credit':manual('25')},
        {'description':manual('Withdrawal'), 'debit':manual('10')},
    ]
    output = calculate(draft)
    assert values(output)['closing_balance'] == '115'
    assert [row['balance'].value for row in output.tables[0].rows] == ['125', '115']
    draft.tables[0].rows.append({'description':manual('Unknown')})
    output = calculate(draft)
    assert values(output)['closing_balance'] is None
    assert values(output)['credit_total'] is None


def test_calculation_fields_are_protected_and_ignored_if_supplied_by_the_client():
    draft = set_values(blank('invoice'), total='999999')
    assert values(calculate(draft))['total'] is None
    draft.tables[0].columns = [col for col in draft.tables[0].columns if col.key != 'quantity']
    with pytest.raises(VertixError, match='columns used in calculations'):
        calculate(draft)


class MissingModel:
    async def require_model(self, name):
        raise VertixError('Ollama test service is offline.', 503)


def test_unstructured_source_maps_to_invoice_with_evidence_and_no_fabrication(tmp_path):
    text = 'Workshop notes\nCurrency: EUR\nPaper ream x2 @ 4.00\nPaper ream x2 @ 4.00\nDiscount: 0\nTax: 0'
    draft = asyncio.run(transform([Page(page=3,text=text,source='ocr')], 'invoice', MissingModel(), Settings(data_dir=tmp_path), lambda _:None))
    assert values(draft)['invoice_number'] is None
    assert values(draft)['total'] == '16.00'
    assert draft.tables[0].rows[0]['unit_price'].evidence.page == 3
    assert len(draft.tables[0].rows) == 2
    assert draft.warnings and draft.incomplete


class FakeModel:
    async def require_model(self, name):
        pass

    async def structured(self, model, schema, system, prompt):
        return schema.model_validate({'merchant':'Invented Company', 'receipt_number':'FAKE-22',
                                      'rows':[{'description':'Marker','stated_amount':'12.00'}]}), 0


def test_reject_unrelated_model_claims_and_unconfirmed_receipt_payment(tmp_path):
    page = Page(page=1,text='Marker | 12.00\nWe have not paid for this item.',source='pasted')
    draft = asyncio.run(transform([page], 'receipt', FakeModel(), Settings(data_dir=tmp_path), lambda _:None))
    assert values(draft)['merchant'] is None and values(draft)['receipt_number'] is None
    assert values(draft)['payment_status'] is None
    assert draft.tables[0].rows[0]['stated_amount'].value == '12.00'


def test_all_templates_have_distinct_models_and_mutually_distinct_controls():
    targets = ('invoice','receipt','contract','statement','report')
    properties = [model_shape(blank(target)).model_json_schema()['properties'].keys() for target in targets]
    assert len({frozenset(keys) for keys in properties}) == 5


def test_exports_match_latest_edits_and_render_only_the_selected_page(tmp_path):
    draft = set_values(blank('invoice'), seller='Synthetic & Co', customer='Cedar Archive', currency='EUR',
                       tax_rate='10', discount_fixed='0', invoice_number='VX-2000', date='2026-12-16')
    draft.tables[0].columns.append(FieldDefinition(key='custom_warranty', label='Warranty'))
    draft.tables[0].rows = [
        {'description':manual(f'Product {index + 1}'), 'quantity':manual('2'), 'unit_price':manual('1.10'),
         'custom_warranty':manual('Printer friendly, one year')} for index in range(65)
    ]
    pdf = PdfReader(io.BytesIO(export_document(draft, 'pdf')))
    assert len(pdf.pages) >= 2
    pdf_text = '\n'.join(page.extract_text() for page in pdf.pages)
    assert '157.30' in pdf_text and 'Synthetic & Co' in pdf_text and 'Warranty' in pdf_text
    assert 'DRAFT' not in pdf_text and 'null' not in pdf_text
    word = Document(io.BytesIO(export_document(draft, 'docx')))
    assert word.tables[0].rows[1].cells[-1].text == 'Printer friendly, one year'
    assert any('157.30' in para.text for para in word.paragraphs)
    for fmt in ('png','jpeg'):
        with Image.open(io.BytesIO(export_document(draft, fmt, 2))) as image:
            assert image.format == fmt.upper() and image.width > 1600
        with pytest.raises(VertixError, match='outside'):
            export_document(draft, fmt, 999)
    assert 'Warranty' in export_document(draft, 'csv').decode('utf-8-sig')
    assert '157.30' in export_document(draft, 'txt').decode('utf-8')
    data = Draft.model_validate_json(export_document(draft, 'json'))
    assert data.tables[0].rows[0]['amount'].origin == 'calculated'
    assert values(data)['total'] == '157.30'


def test_contract_exports_signature_placeholders_and_source_free_blanks():
    draft = blank('contract')
    text = export_document(draft, 'txt').decode()
    assert 'DRAFT AGREEMENT' in text and '________________' in text
    assert 'null' not in text
    assert not any(field.value for field in draft.fields)


def test_utf8_text_file_allows_newlines_rejects_binary():
    assert file_type('A note\nWith a tab\t and ₹.'.encode(), 'note.txt') == 'text/plain'
    with pytest.raises(VertixError):
        file_type(b'ab\x00c', 'note.txt')


def test_statement_source_preserves_empty_debit_and_credit_columns(tmp_path):
    text = (
        'Account: ST-48\nCurrency: GBP\nOpening balance: 50.00\n'
        '2026-11-12 | Deposit | | 18.00\n2026-11-22 | Fees | 7.50 |'
    )
    draft = asyncio.run(transform([Page(page=1,text=text,source='pasted')], 'statement', MissingModel(),
                                  Settings(data_dir=tmp_path), lambda _:None))
    assert [row['description'].value for row in draft.tables[0].rows] == ['Deposit','Fees']
    assert values(draft)['closing_balance'] == '60.50'
