import re
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

from babel.numbers import get_currency_precision, list_currencies

from .schemas import Invoice, Issue

ISO_CURRENCIES = frozenset(list_currencies())
EXPLICIT_SYMBOLS = {'€': 'EUR', '£': 'GBP', '₹': 'INR', 'US$': 'USD', 'A$': 'AUD', 'C$': 'CAD'}
CURRENCY_PATTERN = re.compile(r'(?<![A-Z])(?:US\$|[AC]\$|[A-Z]{3}|[€£₹])(?=\s*[-+]?\s*\d)|(?<=\d)\s*(US\$|[AC]\$|[A-Z]{3}|[€£₹])(?!\w)')


def iso_currency(raw: str | None) -> str | None:
    if not raw:
        return None
    value = raw.strip().upper()
    if value in ISO_CURRENCIES:
        return value
    return EXPLICIT_SYMBOLS.get(value)


def money_currencies(raw: str) -> set[str]:
    return {code for match in CURRENCY_PATTERN.finditer(raw)
            if (code := iso_currency(match.group(1) or match.group(0).strip()))}


def decimal_amount(raw: str | None, precision: int = 2) -> Decimal | None:
    if not raw:
        return None
    value = raw.strip().replace('\u2212', '-').replace('\u00a0', ' ').replace('\u202f', ' ')
    negative = value.startswith('(') and value.endswith(')')
    if negative:
        value = value[1:-1].strip()
    value = re.sub(r'^(?:(?:[A-Z]{3}|US\$|A\$|C\$)\s*|[$€£₹¥]\s*)|(?:\s*[A-Z]{3}|\s*[$€£₹¥])$', '', value)
    if value.startswith(('-', '+')):
        if negative:
            return None
        negative = value[0] == '-'
        value = value[1:].lstrip()
        value = re.sub(r'^(?:US\$|A\$|C\$|[A-Z]{3}|[$€£₹¥])\s*', '', value)
    if not re.fullmatch(r'[0-9][0-9., ]{0,31}', value):
        return None
    if ' ' in value:
        if not re.fullmatch(r'\d{1,3}(?: \d{3})+(?:[.,]\d+)?', value):
            return None
        value = value.replace(' ', '')
    separators = [separator for separator in '.,' if separator in value]
    decimal = None
    if len(separators) == 2:
        decimal = max(separators, key=value.rfind)
    elif separators:
        separator = separators[0]
        tail = value.rsplit(separator, 1)[1]
        if value.count(separator) == 1 and len(tail) <= precision and (len(tail) != 3 or value.startswith('0')):
            decimal = separator
        elif value.count(separator) == 1 and len(tail) == precision == 3:
            return None  # A single three-digit group is ambiguous for a three-decimal currency.
    whole, fraction = value, ''
    if decimal:
        whole, fraction = value.rsplit(decimal, 1)
        if not fraction or len(fraction) > precision or decimal in whole:
            return None
    for group in '.,':
        if group in whole:
            if not re.fullmatch(r'\d{1,3}(?:' + re.escape(group) + r'\d{3})+', whole):
                return None
            whole = whole.replace(group, '')
    if not whole.isdecimal() or len(whole) > 14:
        return None
    try:
        return Decimal(('-' if negative else '') + whole + ('.' + fraction if fraction else ''))
    except InvalidOperation:
        return None


def document_date(raw: str) -> str | None:
    try:
        return date.fromisoformat(raw).isoformat()
    except ValueError:
        pass
    formats = ('%Y/%m/%d', '%Y.%m.%d', '%d %B %Y', '%d %b %Y', '%B %d, %Y', '%b %d, %Y', '%d/%m/%Y', '%m/%d/%Y', '%d-%m-%Y', '%m-%d-%Y')
    answers = set()
    for pattern in formats:
        try:
            answers.add(datetime.strptime(raw, pattern).date().isoformat())
        except ValueError:
            continue
    return next(iter(answers)) if len(answers) == 1 else None


def validate_invoice(invoice: Invoice, kind: str) -> tuple[Invoice, list[Issue]]:
    issues = []
    result = invoice.model_copy(deep=True)

    def add(field, status, message):
        issues.append(Issue(field=field, status=status, message=message))

    required = ('merchant', 'number', 'date', 'total', 'currency') if kind == 'invoice' else ('merchant', 'date', 'total', 'currency')
    for field in required:
        if not getattr(invoice, field):
            add(field, 'missing', f'The source did not supply a usable {field}.')
    if invoice.date:
        result.date = document_date(invoice.date)
        if result.date is None:
            add('date', 'review', 'The date is invalid or ambiguous. Confirm it against the source.')
    result.currency = iso_currency(invoice.currency)
    if invoice.currency and not result.currency:
        add('currency', 'review', 'The currency is ambiguous or unrecognized. Verify the ISO currency code.')
    precision = get_currency_precision(result.currency) if result.currency else 2
    tolerance = Decimal(1).scaleb(-precision)

    def amount(field: str, raw: str | None, scale: int = precision, *, monetary: bool = True):
        currencies = money_currencies(raw) if raw and monetary else set()
        if len(currencies) > 1 or (result.currency and currencies - {result.currency}):
            add(field, 'review', 'This amount uses a different or conflicting currency. Verify the source before adding it to totals.')
            return None
        number = decimal_amount(raw, scale)
        if raw is not None and number is None:
            add(field, 'invalid', 'This amount could not be normalized unambiguously.')
        elif number is not None and number < 0 and field != 'discount':
            add(field, 'review', 'Negative value may represent a credit or adjustment. Verify the source.')
        return number

    amounts = {}
    for field in ('subtotal', 'discount', 'tax', 'total'):
        value = amount(field, getattr(invoice, field))
        amounts[field] = value
        setattr(result, field, f'{value:.{precision}f}' if value is not None else None)

    lines = []
    seen = set()
    for index, item in enumerate(invoice.line_items):
        prefix = f'line_items.{index}'
        quantity = amount(prefix + '.quantity', item.quantity, 4, monetary=False)
        price = amount(prefix + '.unit_price', item.unit_price)
        line = amount(prefix + '.amount', item.amount)
        if quantity is not None and quantity <= 0:
            add(prefix + '.quantity', 'review', 'Expected a positive quantity.')
        if quantity is not None and price is not None and line is not None and abs(quantity * price - line) >= tolerance:
            add(prefix + '.amount', 'review', 'Quantity multiplied by unit price does not match the stated line amount.')
        if line is not None:
            lines.append(line)
        signature = (item.description.casefold(), quantity, price, line)
        if signature in seen:
            add(prefix, 'review', 'This line repeats an earlier item. Verify whether both appearances are intentional.')
        seen.add(signature)
        target = result.line_items[index]
        target.quantity = format(quantity, 'f') if quantity is not None else None
        target.unit_price = f'{price:.{precision}f}' if price is not None else None
        target.amount = f'{line:.{precision}f}' if line is not None else None

    subtotal, discount, tax, total = (amounts[name] for name in ('subtotal', 'discount', 'tax', 'total'))
    if subtotal is not None and lines and len(lines) == len(invoice.line_items) and abs(sum(lines, Decimal(0)) - subtotal) >= tolerance:
        add('subtotal', 'review', 'The extracted line amounts do not match the subtotal. Check whether line items are missing.')
    if discount is not None and subtotal is not None and subtotal >= 0 and abs(discount) > subtotal:
        add('discount', 'review', 'The discount exceeds the subtotal.')
    if subtotal is not None and total is not None and (invoice.tax is None or tax is not None) and (invoice.discount is None or discount is not None):
        if abs(subtotal + (tax or Decimal(0)) - abs(discount or Decimal(0)) - total) >= tolerance:
            add('total', 'review', 'Subtotal plus stated tax minus stated discount does not match total. Check fees or missing values.')
    return result, issues
