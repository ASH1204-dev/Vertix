import json
import re
from collections import defaultdict

from pydantic import Field, create_model

from .errors import VertixError
from .extraction import AMOUNT_AT_START, SYSTEM, SUSPICIOUS, chunks, evidence_for
from .schemas import Event
from .transform_calculate import calculate, parse_decimal
from .transform_types import Body, SourceEvidence, Strict, Value, blank
from .validation import document_date, iso_currency, money_currencies

ALIASES = {
    'seller': ('seller', 'vendor', 'supplier', 'seller name'), 'seller_address': ('seller address', 'vendor address'),
    'merchant': ('merchant', 'vendor', 'store'), 'merchant_address': ('merchant address', 'store address'),
    'customer': ('customer', 'customer name', 'billed to', 'bill to', 'buyer'),
    'customer_address': ('customer address', 'billing address'), 'date': ('date', 'invoice date', 'receipt date', 'transaction date', 'report date'),
    'invoice_number': ('invoice number', 'invoice no', 'invoice id'), 'receipt_number': ('receipt number', 'receipt no', 'receipt id'),
    'payment_terms': ('payment terms',), 'payment_method': ('payment method', 'paid by'),
    'currency': ('currency', 'currency code'), 'payment_status': ('payment status', 'status'),
    'tax_fixed': ('tax', 'fixed tax', 'tax amount', 'vat amount', 'gst amount'), 'tax_rate': ('tax rate', 'vat rate', 'gst rate'),
    'discount_fixed': ('discount', 'fixed discount', 'discount amount'), 'discount_rate': ('discount rate',),
    'title': ('title', 'report title', 'agreement title'), 'party_a': ('first party', 'party a'), 'party_b': ('second party', 'party b'),
    'scope': ('scope', 'scope of work'), 'obligations': ('obligations', 'responsibilities'),
    'duration': ('duration', 'term'), 'termination': ('termination', 'termination conditions'),
    'account': ('account', 'account number'), 'account_holder': ('account holder',),
    'period_start': ('period start', 'statement start'), 'period_end': ('period end', 'statement end'),
    'opening_balance': ('opening balance', 'starting balance'),
    'author': ('author', 'prepared by'), 'introduction': ('introduction', 'background'),
    'objectives': ('objectives', 'objective'), 'findings': ('findings', 'finding', 'results'),
    'observations': ('observations', 'observation'), 'conclusions': ('conclusions', 'conclusion'),
    'recommendations': ('recommendations', 'recommendation'),
}
REFERENCE_ALIASES = {
    'subtotal': ('subtotal', 'sub total'), 'total': ('total', 'grand total', 'invoice total', 'receipt total', 'total due', 'amount due'),
    'debit_total': ('total debit', 'total debits'), 'credit_total': ('total credit', 'total credits'),
    'closing_balance': ('closing balance', 'ending balance'),
}
AGREEMENT_CLAUSES = {'scope', 'obligations', 'payment_terms', 'duration', 'termination'}
IDENTITY_CONTEXT = {
    'seller':r'\b(seller|vendor|supplier|sold by|from)\b',
    'merchant':r'\b(merchant|vendor|store|sold by)\b',
    'customer':r'\b(customer|buyer|bill(?:ed)? to|client|sold to)\b',
    'seller_address':r'\b(seller|vendor|supplier)\b.*\baddress\b',
    'merchant_address':r'\b(merchant|store)\b.*\baddress\b',
    'customer_address':r'\b(customer|billing|bill to)\b.*\baddress\b',
    'invoice_number':r'\binvoice\b',
    'receipt_number':r'\breceipt\b',
    'account':r'\baccount\b',
    'account_holder':r'\baccount holder\b',
    'party_a':r'\b(first party|party a)\b',
    'party_b':r'\b(second party|party b)\b',
    'author':r'\b(author|prepared by|written by)\b',
}
PRICE = r'(?:(?:[A-Z]{3}|(?:US|A|C)?\$|[€£₹¥])\s*)?[0-9]+(?:[.,][0-9]+)*(?:\s+[A-Z]{3})?'
ITEM = re.compile(r'^\s*(?:[-•]\s+)?(?P<description>.+?)\s+(?:x\s*)?(?P<quantity>\d+(?:\.\d+)?)\s*(?:@|x|×|at)\s*(?P<unit_price>' + PRICE + r')\s*(?:each)?\s*$', re.I)


def supported_lines(pages):
    return [(page.page, line.strip()) for page in pages for line in page.text.splitlines()
            if line.strip() and not SUSPICIOUS.search(line)]


def locate_label(line, aliases):
    for label in aliases:
        if match := re.fullmatch(re.escape(label) + r'\s*[:=]\s*(.+)', line, re.I):
            return match.group(1).strip()
    return None


def extracted(raw, page, quote):
    return Value(value=raw[:2000], origin='extracted', evidence=SourceEvidence(page=page, quote=quote[:300]))


def payment(raw):
    normalized = raw.lower().rstrip('.').strip()
    if normalized in {'paid', 'paid in full', 'payment received', 'payment complete', 'payment completed'}:
        return 'Paid'
    if normalized in {'not paid', 'unpaid', 'outstanding'}:
        return 'Unpaid'
    if normalized in {'pending', 'processing', 'payment pending'}:
        return 'Pending'
    return None


def explicit_values(draft, lines):
    found = defaultdict(dict)
    invalid = set()
    field_defs = {item.key: item for item in draft.fields}
    reference_labels = {key: labels for key, labels in REFERENCE_ALIASES.items() if key in field_defs}
    for page, line in lines:
        for key, aliases in ALIASES.items() | reference_labels.items():
            if key not in field_defs:
                continue
            raw = locate_label(line, aliases)
            if raw is None and key == 'payment_status' and line.lower().rstrip('.') in {'paid in full', 'payment received', 'payment completed'}:
                raw = line
            if raw is None:
                continue
            if key == 'payment_status':
                raw = payment(raw)
            elif key == 'currency':
                raw = iso_currency(raw)
            elif key in REFERENCE_ALIASES:
                amount = AMOUNT_AT_START.match(raw)
                raw = amount.group(0).strip() if amount else None
            elif key in ('tax_fixed', 'discount_fixed') and raw.endswith('%'):
                key = key.replace('_fixed', '_rate')
            if raw and field_defs[key].type == 'decimal' and parse_decimal(raw.removesuffix('%').strip()) is None:
                invalid.add(key)
                continue
            if raw:
                found[key].setdefault(raw.casefold(), extracted(raw, page, line))
    for key in invalid - found.keys():
        draft.warnings.append('The source amount for ' + field_defs[key].label.lower() + ' could not be read. Check the original.')
    explicit = set(found) | invalid
    for key, values in found.items():
        if len(values) != 1:
            draft.warnings.append('Conflicting source values for ' + field_defs[key].label.lower() + '. Check the original.')
            continue
        value = next(iter(values.values()))
        if key in REFERENCE_ALIASES:
            draft.reference_totals[key] = value
        else:
            field_defs[key].value, field_defs[key].origin, field_defs[key].evidence = value.value, value.origin, value.evidence
    return explicit


def from_columns(parts, target):
    if target in ('invoice', 'receipt'):
        if len(parts) in {3, 4} and parse_decimal(parts[1]) is not None and parse_decimal(parts[2]) is not None:
            return dict(zip(('description','quantity','unit_price'), parts))
        if target == 'receipt' and len(parts) == 2 and parse_decimal(parts[1]) is not None:
            return dict(zip(('description','stated_amount'), parts))
    if target == 'statement' and len(parts) == 4 and document_date(parts[0]):
        if any(parse_decimal(amount) is not None for amount in parts[2:]):
            return {key:value for key,value in zip(('date','description','debit','credit'),parts) if value}
    if target == 'contract' and len(parts) == 2 and document_date(parts[1]):
        return dict(zip(('deliverable','due_date'), parts))
    if target == 'report' and len(parts) in {2,3} and parse_decimal(parts[1]) is not None:
        return dict(zip(('metric','value','unit'), parts))
    return None


def explicit_rows(target, lines):
    rows = []
    for page, line in lines:
        match = ITEM.fullmatch(line) if target in ('invoice', 'receipt') else None
        values = match.groupdict() if match else None
        if values is None and ('|' in line or '\t' in line):
            record = line.removeprefix('|').removesuffix('|') if line.startswith('|') else line
            values = from_columns([part.strip() for part in re.split(r'\||\t', record)], target)
        if values is None and target == 'invoice':
            # Printed tables often separate quantity, unit price and amount with spaces.
            match = re.fullmatch(r'(.+?)\s+(\d+(?:\.\d+)?)\s+(' + PRICE + r')\s+(' + PRICE + r')', line)
            if match and not re.search(r'(?i)^(subtotal|total|tax|discount|page)\b', line):
                values = dict(zip(('description','quantity','unit_price'), match.groups()))
        if values:
            rows.append((page, line, {key:extracted(value, page, line) for key,value in values.items() if value}))
    return rows


def model_shape(draft):
    fields = {
        field.key:(Body | None, None) for field in draft.fields
        if not field.calculated and field.type != 'decimal' and field.key not in ({'payment_status'} | (AGREEMENT_CLAUSES if draft.target == 'contract' else set()))
    }
    columns = {column.key:(Body | None, None) for column in draft.tables[0].columns if not column.calculated}
    name = draft.target.title()
    row = create_model(name + 'SourceRow', __base__=Strict, **columns)
    return create_model(name + 'Source', __base__=Strict, rows=(list[row], Field(default_factory=list, max_length=14)), **fields)


def grounded_rows(target, proposals, section, deterministic):
    required = {'invoice':'description', 'receipt':'description', 'statement':'description', 'contract':'deliverable', 'report':'metric'}[target]
    for proposal in proposals:
        values = proposal.model_dump(exclude_none=True)
        if required not in values or len(values) < 2:
            continue
        label = values[required]
        # Keep row values together. Matching unit prices elsewhere cannot justify a cell.
        for page, line in section:
            if not evidence_for([(page, line)], label):
                continue
            if (page, line) in deterministic:
                break
            cells = {key:extracted(value, page, line) for key,value in values.items() if evidence_for([(page, line)], value)}
            supported = len(cells) >= 2
            if target == 'invoice':
                supported = cells.keys() >= {'description', 'quantity', 'unit_price'}
            elif target == 'receipt':
                supported = cells.keys() >= {'description', 'stated_amount'} or cells.keys() >= {'description','quantity','unit_price'}
            elif target == 'statement':
                supported = 'date' in cells and ('debit' in cells or 'credit' in cells)
            if supported:
                yield page, line, cells
                break


async def transform(pages, target, provider, settings, progress):
    draft = blank(target)
    lines = supported_lines(pages)
    explicit = explicit_values(draft, lines)
    metadata = {line for _,line in lines if any(locate_label(line, aliases) for aliases in ALIASES.values())}
    parsed = explicit_rows(target, lines)
    deterministic = {(page, line) for page,line,_ in parsed}
    suggestions = defaultdict(dict)
    rows = list(parsed)
    shape = model_shape(draft)

    try:
        sections = chunks(pages, settings)
        await provider.require_model(settings.inference_model)
        for index, section in enumerate(sections, 1):
            progress(Event(stage='Extract', progress=45 + (index - 1) * 38 // len(sections),
                           message=f'Finding source details for the {target} draft, section {index} of {len(sections)}.'))
            prompt = json.dumps({'target':target, 'source':'\n'.join(line for _,line in section)}, ensure_ascii=False)
            system = SYSTEM + (
                ' Populate only fields explicitly supported by this source. Existing document type is irrelevant. '
                'Preserve each table row from one source line. Return exact source substrings, never rewrite text.'
            )
            result, _ = await provider.structured(settings.inference_model, shape, system, prompt)
            for key, raw in result.model_dump(exclude_none=True, exclude={'rows'}).items():
                if key in explicit or not (reference := evidence_for(section, raw)):
                    continue
                pattern = IDENTITY_CONTEXT.get(key)
                if pattern and not re.search(pattern, reference.quote, re.I):
                    continue
                if key == 'currency':
                    raw = iso_currency(raw)
                    if not raw:
                        continue
                suggestions[key].setdefault(raw.casefold(), extracted(raw, reference.page, reference.quote))
            rows.extend(grounded_rows(target, result.rows, [(page,line) for page,line in section if line not in metadata], deterministic))
    except VertixError as error:
        if settings.mode == 'online' and error.status in {429, 503}:
            raise
        draft.warnings.append('Model extraction was incomplete. Explicit source details are shown where available. ' + str(error))

    for field in draft.fields:
        candidates = suggestions[field.key]
        if len(candidates) == 1:
            value = next(iter(candidates.values()))
            field.value, field.origin, field.evidence = value.value, value.origin, value.evidence
        elif len(candidates) > 1:
            draft.warnings.append('Multiple source candidates for ' + field.label.lower() + '. Check the original.')

    unique = {}
    for page, line, cells in rows:
        unique.setdefault((page, line), cells)
    known = set(lines)
    ordered = [unique[key] for key in lines if key in unique]
    ordered.extend(cells for key, cells in unique.items() if key not in known)
    if len(ordered) > 100:
        draft.warnings.append('Only the first 100 table rows fit this draft. Split the source to process the remainder.')
    draft.tables[0].rows = ordered[:100]
    currency = next((item for item in draft.fields if item.key == 'currency'), None)
    if currency and not currency.value and 'currency' not in explicit:
        currencies = {}
        for row in draft.tables[0].rows:
            for key in ('unit_price','stated_amount','debit','credit'):
                value = row.get(key)
                if value and value.value:
                    for code in money_currencies(value.value):
                        currencies.setdefault(code, value.evidence)
        if len(currencies) == 1:
            code, evidence = next(iter(currencies.items()))
            currency.value, currency.origin, currency.evidence = code, 'extracted', evidence
        elif len(currencies) > 1:
            draft.warnings.append('Multiple currencies appear in the source. Check the amounts before calculating totals.')
    if not any(field.value for field in draft.fields) and not rows:
        draft.warnings.insert(0, 'No reliable values matched the selected document type. Fill the editable blanks from your source.')
    draft.warnings = draft.warnings[:16]
    progress(Event(stage='Validate', progress=90, message='Checking source support and calculating dependent values.'))
    return calculate(draft)
