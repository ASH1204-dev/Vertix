from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Target = Literal['invoice', 'receipt', 'contract', 'statement', 'report']
Key = Annotated[str, StringConstraints(pattern=r'^[a-z][a-z_0-9]{0,63}$')]
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=72)]
Body = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
Origin = Literal['extracted', 'manual', 'calculated', 'missing']
ValueType = Literal['text', 'long', 'date', 'decimal', 'payment']


class Strict(BaseModel):
    model_config = ConfigDict(extra='forbid')


class SourceEvidence(Strict):
    page: int = Field(ge=1)
    quote: Body


class Value(Strict):
    value: Body | None = None
    origin: Origin = 'missing'
    evidence: SourceEvidence | None = None

    @model_validator(mode='after')
    def verify(self):
        if self.value is None:
            self.origin, self.evidence = 'missing', None
        elif self.origin == 'missing' or (self.origin == 'extracted') != bool(self.evidence):
            raise ValueError('Source evidence is required for extracted values only.')
        return self


class FieldDefinition(Strict):
    key: Key
    label: Label
    type: ValueType = 'text'
    required: bool = False
    locked: bool = False
    calculated: bool = False


class DraftField(FieldDefinition, Value):
    pass


class Table(Strict):
    key: Key
    label: Label
    columns: list[FieldDefinition] = Field(min_length=1, max_length=10)
    rows: list[dict[Key, Value]] = Field(default_factory=list, max_length=100)

    @model_validator(mode='after')
    def verify_columns(self):
        keys = {column.key for column in self.columns}
        if len(keys) != len(self.columns) or any(row.keys() - keys for row in self.rows):
            raise ValueError('Table values must refer to unique column IDs.')
        return self


class Finding(Strict):
    field: str
    message: str


class Draft(Strict):
    target: Target
    fields: list[DraftField] = Field(max_length=40)
    tables: list[Table] = Field(max_length=4)
    reference_totals: dict[Key, Value] = Field(default_factory=dict, max_length=12)
    warnings: list[Body] = Field(default_factory=list, max_length=16)
    findings: list[Finding] = Field(default_factory=list, max_length=300)
    incomplete: bool = True

    @model_validator(mode='after')
    def verify_keys(self):
        if len({field.key for field in self.fields}) != len(self.fields) or len({table.key for table in self.tables}) != len(self.tables):
            raise ValueError('Use unique field and table IDs.')
        return self


def definition(key, label, type='text', *, required=False, locked=False, calculated=False):
    return FieldDefinition(key=key, label=label, type=type, required=required, locked=required or locked or calculated, calculated=calculated)


def money(key, label, *, required=False, locked=False, calculated=False):
    return definition(key, label, 'decimal', required=required, locked=locked, calculated=calculated)


def metadata(*fields):
    return [DraftField(**field.model_dump()) for field in fields]


def blank(target: Target) -> Draft:
    d = definition
    number = money
    currency = d('currency', 'Currency', required=True)
    description = d('description', 'Description', required=True)
    quantity = number('quantity', 'Quantity', required=True)
    price = number('unit_price', 'Unit price', required=True)
    amount = number('amount', 'Amount', calculated=True)
    if target == 'invoice':
        fields = [
            d('seller', 'Seller', required=True), d('seller_address', 'Seller address', 'long'),
            d('customer', 'Customer', required=True), d('customer_address', 'Customer address', 'long'),
            d('invoice_number', 'Invoice number', required=True), d('date', 'Invoice date', 'date', required=True),
            d('payment_terms', 'Payment terms', 'long'), currency,
            number('discount_rate', 'Discount rate (%)', locked=True), number('discount_fixed', 'Fixed discount', locked=True),
            number('tax_rate', 'Tax rate (%)', locked=True), number('tax_fixed', 'Fixed tax', locked=True),
            number('subtotal', 'Subtotal', calculated=True), number('discount', 'Discount', calculated=True),
            number('tax', 'Tax', calculated=True), number('total', 'Total due', calculated=True),
        ]
        table = Table(key='items', label='Invoice items', columns=[description, quantity, price, amount])
    elif target == 'receipt':
        fields = [
            d('merchant', 'Merchant', required=True), d('merchant_address', 'Merchant address', 'long'),
            d('customer', 'Customer'), d('receipt_number', 'Receipt number'), d('date', 'Transaction date', 'date', required=True),
            d('payment_method', 'Payment method'), d('payment_status', 'Payment status', 'payment', required=True),
            currency, number('total', 'Receipt total', calculated=True),
        ]
        table = Table(key='items', label='Purchased items', columns=[
            description, number('quantity', 'Quantity', locked=True), number('unit_price', 'Unit price', locked=True),
            number('stated_amount', 'Recorded amount', locked=True), amount,
        ])
    elif target == 'contract':
        fields = [
            d('title', 'Agreement title', required=True), d('party_a', 'First party', required=True),
            d('party_b', 'Second party', required=True), d('scope', 'Scope', 'long', required=True),
            d('obligations', 'Obligations', 'long'), d('payment_terms', 'Payment terms', 'long'),
            d('duration', 'Duration'), d('termination', 'Termination conditions', 'long'),
        ]
        table = Table(key='deadlines', label='Deadlines and deliverables', columns=[
            d('deliverable', 'Deliverable', required=True), d('due_date', 'Due date', 'date', required=True),
        ])
    elif target == 'statement':
        fields = [
            d('account', 'Account', required=True), d('account_holder', 'Account holder'),
            d('period_start', 'Period start', 'date', required=True), d('period_end', 'Period end', 'date', required=True),
            currency, number('opening_balance', 'Opening balance', required=True),
            number('debit_total', 'Total debits', calculated=True), number('credit_total', 'Total credits', calculated=True),
            number('closing_balance', 'Closing balance', calculated=True),
        ]
        table = Table(key='transactions', label='Transactions', columns=[
            d('date', 'Transaction date', 'date', required=True), description, number('debit', 'Debit', locked=True),
            number('credit', 'Credit', locked=True), number('balance', 'Running balance', calculated=True),
        ])
    else:
        fields = [
            d('title', 'Report title', required=True), d('author', 'Author'), d('date', 'Report date', 'date'),
            d('introduction', 'Introduction', 'long'), d('objectives', 'Objectives', 'long'),
            d('findings', 'Findings', 'long'), d('observations', 'Observations', 'long'),
            d('conclusions', 'Conclusions', 'long'), d('recommendations', 'Recommendations', 'long'),
        ]
        table = Table(key='data', label='Supporting data', columns=[
            d('metric', 'Measure', required=True), d('value', 'Value'), d('unit', 'Unit'),
        ])
    return Draft(target=target, fields=metadata(*fields), tables=[table])
