import re
from decimal import Decimal, ROUND_HALF_UP, localcontext

from babel.numbers import get_currency_precision

from .errors import VertixError
from .transform_types import Draft, FieldDefinition, Finding, Value, blank
from .validation import decimal_amount, document_date, iso_currency, money_currencies

MONEY_INPUTS = {'unit_price', 'stated_amount', 'debit', 'credit', 'discount_fixed', 'tax_fixed', 'opening_balance'}
PLAIN_DECIMAL = re.compile(r'[+-]?\d{1,14}(?:\.\d{1,6})?')


def parse_decimal(raw: str | None, precision: int = 6):
    if raw is None:
        return None
    literal = raw.strip().replace('−', '-')
    literal = re.sub(r'^(?:US\$|[AC]\$|[A-Z]{3}|[$€£₹¥])\s*|\s*(?:[A-Z]{3}|[$€£₹¥])$', '', literal)
    if PLAIN_DECIMAL.fullmatch(literal):
        number = Decimal(literal)
        return number if number.normalize().as_tuple().exponent >= -precision else None
    return decimal_amount(raw, precision)


def protected_definition(definition, standard, permit_custom):
    if standard:
        return standard.model_dump(include=set(FieldDefinition.model_fields)) | {
            'label': standard.label if standard.locked else definition.label,
        }
    if not permit_custom or not definition.key.startswith('custom_'):
        raise VertixError('This draft contains a field or column outside its template.', 422)
    return FieldDefinition(key=definition.key, label=definition.label, type='long' if definition.type == 'long' else 'text').model_dump()


def validate_structure(draft, template):
    standard_fields = {field.key: field for field in template.fields}
    fields = {field.key: field for field in draft.fields}
    if any(field.locked and field.key not in fields for field in template.fields):
        raise VertixError('Restore required fields and calculation inputs before saving this draft.', 422)
    for field in draft.fields:
        for key, value in protected_definition(field, standard_fields.get(field.key), True).items():
            setattr(field, key, value)
    templates = {table.key: table for table in template.tables}
    if templates.keys() - {table.key for table in draft.tables}:
        raise VertixError('The original table is required.', 422)
    for table in draft.tables:
        standard = templates.get(table.key)
        if not standard and (draft.target != 'report' or not table.key.startswith('custom_')):
            raise VertixError('Additional tables are supported in report drafts.', 422)
        expected = {column.key: column for column in standard.columns} if standard else {}
        if any(col.locked and col.key not in {column.key for column in table.columns} for col in expected.values()):
            raise VertixError('Restore the columns used in calculations before saving this draft.', 422)
        table.columns = [FieldDefinition(**protected_definition(column, expected.get(column.key), True)) for column in table.columns]


def calculate(payload: Draft) -> Draft:
    draft = payload.model_copy(deep=True)
    template = blank(draft.target)
    validate_structure(draft, template)
    draft.findings = []
    fields = {field.key: field for field in draft.fields}

    def flag(key: str, message: str):
        if len(draft.findings) < 300:
            draft.findings.append(Finding(field=key, message=message))

    def field_value(key):
        field = fields.get(key)
        return field.value if field else None

    def validate(definition, value, label):
        if value is None:
            if definition.required:
                flag(label, 'This value is missing.')
        elif definition.type == 'date' and document_date(value) is None:
            flag(label, 'Enter an unambiguous date, such as 2026-12-16.')
        elif definition.type == 'payment' and value not in {'Paid', 'Unpaid', 'Pending'}:
            flag(label, 'Choose a payment status supported by the source or confirmed by you.')

    for field in draft.fields:
        if field.calculated:
            field.value, field.origin, field.evidence = None, 'missing', None
        else:
            validate(field, field.value, field.label)

    currency = iso_currency(field_value('currency'))
    if 'currency' in fields and field_value('currency') and not currency:
        flag('Currency', 'Enter an ISO currency code or an unambiguous currency symbol.')
    scale = get_currency_precision(currency) if currency else None

    def number(raw, key, label, signed=False):
        if raw is None:
            return None
        amount = parse_decimal(raw)
        if amount is None or (not signed and amount < 0) or (key == 'quantity' and not amount):
            flag(label, 'Enter a valid ' + ('positive quantity.' if key == 'quantity' else 'amount.'))
            return None
        if key in MONEY_INPUTS:
            applied = money_currencies(raw)
            if applied and applied != {currency}:
                flag(label, 'This amount uses a different currency. Enter amounts in the document currency.')
                return None
            if scale is not None and key != 'unit_price' and amount.normalize().as_tuple().exponent < -scale:
                flag(label, 'This amount has more precision than the document currency.')
                return None
        return amount

    def round_money(amount):
        if amount is None or scale is None:
            return None
        with localcontext() as context:
            context.prec = 48
            return amount.quantize(Decimal(1).scaleb(-scale), rounding=ROUND_HALF_UP)

    def result(amount):
        rounded = round_money(amount)
        return Value(value=format(rounded, 'f'), origin='calculated') if rounded is not None else Value()

    def save(key, amount):
        computed = result(amount)
        fields[key].value, fields[key].origin = computed.value, computed.origin

    def both(first, second, operator):
        if first is None or second is None:
            return None
        with localcontext() as context:
            context.prec = 48
            return operator(first, second)

    def add(first, second):
        return first + second

    def sum_complete(values):
        return sum(values, Decimal(0)) if values and None not in values else None

    table = next(item for item in draft.tables if item.key == template.tables[0].key)
    for item in draft.tables:
        clean = []
        for row in item.rows:
            clean.append({col.key: (Value() if col.calculated else row.get(col.key, Value())) for col in item.columns})
        item.rows = clean
        for index, row in enumerate(item.rows, 1):
            for column in item.columns:
                if not column.calculated:
                    validate(column, row[column.key].value, f'{item.label} row {index}, {column.label}')

    if draft.target in ('invoice', 'receipt'):
        if not table.rows:
            flag(table.label, 'Add an item to calculate totals.')
        items = []
        for index, row in enumerate(table.rows, 1):
            prefix = f'Item {index}'
            qty = number(row['quantity'].value, 'quantity', prefix + ' quantity')
            price = number(row['unit_price'].value, 'unit_price', prefix + ' unit price')
            amount = round_money(both(qty, price, lambda a, b: a * b))
            if draft.target == 'receipt':
                recorded = number(row['stated_amount'].value, 'stated_amount', prefix + ' recorded amount')
                if amount is not None and recorded is not None and amount != recorded:
                    flag(prefix, 'The calculated amount differs from the recorded amount.')
                if amount is None:
                    amount = recorded
                if amount is None:
                    flag(prefix, 'Supply a recorded amount or both a quantity and a unit price.')
            items.append(amount)
            row['amount'] = result(amount)
        subtotal = sum_complete(items)
        if draft.target == 'receipt':
            save('total', subtotal)
        else:
            save('subtotal', subtotal)

            def charge(name, base):
                fixed_key, rate_key = name + '_fixed', name + '_rate'
                fixed, rate = field_value(fixed_key), field_value(rate_key)
                if fixed is not None and rate is not None:
                    flag(name.title(), 'Choose a fixed amount or a percentage.')
                    return None
                if fixed is not None:
                    return number(fixed, fixed_key, name.title())
                if rate is not None:
                    percent = parse_decimal(rate.removesuffix('%').strip())
                    if percent is None or percent < 0 or percent > 100:
                        flag(name.title(), 'Enter a percentage between 0 and 100.')
                        return None
                    return round_money(both(base, percent, lambda a, b: a * b / 100))
                flag(name.title(), 'Enter a fixed amount or rate. Use zero if none applies.')
                return None

            discount = charge('discount', subtotal)
            if discount is not None and subtotal is not None and discount > subtotal:
                flag('Discount', 'The discount exceeds the subtotal.')
                discount = None
            save('discount', discount)
            net = both(subtotal, discount, lambda a, b: a - b)
            tax = charge('tax', net)
            save('tax', tax)
            save('total', both(net, tax, add))
    elif draft.target == 'statement':
        if not table.rows:
            flag(table.label, 'Add transaction rows before calculating a closing balance.')
        beginning, end = (document_date(field_value(key) or '') for key in ('period_start', 'period_end'))
        if beginning and end and beginning > end:
            flag('Statement period', 'The end date precedes the start date.')
        balance = number(field_value('opening_balance'), 'opening_balance', 'Opening balance', signed=True)
        debits, credits = [], []
        previous = None
        for index, row in enumerate(table.rows, 1):
            prefix = f'Transaction {index}'
            date = document_date(row['date'].value or '')
            if date and ((beginning and date < beginning) or (end and date > end)):
                flag(prefix, 'The transaction date falls outside the statement period.')
            if date and previous and date < previous:
                flag(prefix, 'Running balances use the order of the rows. Check the transaction order.')
            previous = date or previous
            debit, credit = (number(row[key].value, key, prefix + ' ' + key) for key in ('debit', 'credit'))
            if debit is not None and row['credit'].value is None:
                credit = Decimal(0)
            elif credit is not None and row['debit'].value is None:
                debit = Decimal(0)
            if debit is None or credit is None or (debit and credit):
                flag(prefix, 'Supply either a debit or a credit for this transaction.')
                debit, credit = None, None
            debits.append(debit)
            credits.append(credit)
            difference = both(credit, debit, lambda a, b: a - b)
            balance = both(balance, difference, add)
            row['balance'] = result(balance)
        save('debit_total', sum_complete(debits))
        save('credit_total', sum_complete(credits))
        save('closing_balance', balance if table.rows else None)
    elif draft.target == 'report':
        narrative = ['introduction', 'objectives', 'findings', 'observations', 'conclusions', 'recommendations']
        if not any(field_value(key) for key in narrative) and not any(t.rows for t in draft.tables):
            flag('Report content', 'Add a narrative section or a table.')

    for key, reference in draft.reference_totals.items():
        field = fields.get(key)
        if not field or not field.calculated or reference.value is None:
            continue
        original = number(reference.value, 'stated_amount', 'Source ' + field.label, signed=True)
        computed = parse_decimal(field.value)
        if original is not None and computed is not None and original != computed:
            flag(field.label, f'The computed value differs from the source amount ({reference.value}).')
    draft.incomplete = bool(draft.findings or draft.target == 'contract')
    return draft
