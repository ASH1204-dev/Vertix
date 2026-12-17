from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from .transform_types import Draft, Target

Short = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)]
Note = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=600)]
Kind = Literal['invoice', 'receipt', 'general']
Stage = Literal['Ingest', 'Parse', 'OCR', 'Extract', 'Validate', 'Store']
JobStatus = Literal['queued', 'running', 'completed', 'failed', 'cancelled']


class Contract(BaseModel):
    model_config = ConfigDict(extra='forbid')


class Page(Contract):
    page: int
    text: str
    source: Literal['pdf_text', 'ocr', 'pasted']
    tables: list[list[list[str | None]]] = Field(default_factory=list)


class LineItem(Contract):
    description: Short
    quantity: Short | None = None
    unit_price: Short | None = None
    amount: Short | None = None


class Invoice(Contract):
    merchant: Short | None = None
    number: Short | None = None
    date: Short | None = None
    customer: Short | None = None
    subtotal: Short | None = None
    discount: Short | None = None
    tax: Short | None = None
    total: Short | None = None
    currency: Short | None = None
    line_items: list[LineItem] = Field(default_factory=list, max_length=30)


class KeyValue(Contract):
    key: Short
    value: Short


class General(Contract):
    document_type: Short | None = None
    summary: Note | None = None
    important_information: list[Short] = Field(default_factory=list, max_length=12)
    names: list[Short] = Field(default_factory=list, max_length=12)
    organizations: list[Short] = Field(default_factory=list, max_length=12)
    dates: list[Short] = Field(default_factory=list, max_length=12)
    monetary_amounts: list[Short] = Field(default_factory=list, max_length=12)
    key_values: list[KeyValue] = Field(default_factory=list, max_length=12)


class CustomFields(Contract):
    fields: list[KeyValue] = Field(default_factory=list, max_length=12)


class Evidence(Contract):
    page: int
    quote: str


class Issue(Contract):
    field: str
    status: Literal['missing', 'invalid', 'review']
    message: str


class Fields(Contract):
    invoiceId: str = Field(default='', max_length=240)
    vendor: str = Field(default='', max_length=240)
    subtotal: str = Field(default='', max_length=240)
    tax: str = Field(default='', max_length=240)
    total: str = Field(default='', max_length=240)


class Report(Contract):
    documentId: UUID
    kind: Kind
    mode: Literal['live'] = 'live'
    fields: Fields
    data: Invoice | General
    raw: dict
    custom: list[KeyValue]
    evidence: dict[str, Evidence]
    issues: list[Issue]
    fieldStatus: dict[str, Literal['extracted', 'missing', 'invalid', 'review']]
    pages: list[Page]
    model: str
    inferenceMs: int
    elapsedMs: int


class Event(Contract):
    stage: Stage
    progress: int = Field(ge=0, le=100)
    message: str


class JobResult(Contract):
    documentId: UUID
    fields: Fields
    draft: Draft | None = None
    draftId: UUID | None = None
    mode: Literal['live'] = 'live'


class Job(Contract):
    jobId: UUID
    status: JobStatus
    event: Event
    error: str | None = None
    result: JobResult | None = None


class JobCreated(Contract):
    jobId: UUID


class Process(Contract):
    transformTo: Target | None = None
    kind: Kind | None = None
    instruction: Note | None = None


class Paste(Contract):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=48_000)]
    name: Short = 'Pasted text'


class ReviewInput(Contract):
    decision: Literal['Accepted', 'Rejected']
    notes: str = Field(default='', max_length=4000)
    fields: Fields
    date: datetime | None = None


class Review(ReviewInput):
    id: UUID
    date: datetime


class Document(Contract):
    id: UUID
    name: str
    added: datetime
    status: Literal['Ready', 'Pending review', 'Local file', 'Online file', 'Accepted', 'Rejected']
    kind: Literal['local'] = 'local'
    mimeType: str
    bytes: int
    duplicate: bool = False
    processingStatus: JobStatus | Literal['unprocessed']
    reviews: list[Review]
    original: Fields | None = None
    fields: Fields | None = None


class DocumentPage(Contract):
    items: list[Document]
    nextOffset: int | None


class Prompt(Contract):
    prompt: Note
    model: Short | None = None


class Answer(Contract):
    answer: str = Field(min_length=1, max_length=4000)


class PlaygroundResult(Answer):
    model: str
    latencyMs: int


class Consent(Contract):
    consent: Literal[True]

    @field_validator('consent', mode='before')
    @classmethod
    def explicit_consent(cls, value):
        if value is not True:
            raise ValueError('Cloud synchronization requires an explicit JSON true value.')
        return value


class CloudDocument(Contract):
    id: UUID
    storagePath: str
    status: Literal['available'] = 'available'


class Status(Contract):
    mode: Literal['live'] = 'live'
    api: bool = True
    model: bool
    auth: bool
    cloud: bool


class Health(Contract):
    status: Literal['ok'] = 'ok'
    database: Literal['ready'] = 'ready'


class Models(Contract):
    available: bool
    model: str
    models: list[str]


class OCRStatus(Contract):
    available: bool
    version: str | None = None
    languages: list[str] = Field(default_factory=list)


class Storage(Contract):
    available: bool = True
    mode: Literal['browser'] = 'browser'
    persistence: Literal['local-sqlite', 'supabase'] = 'local-sqlite'
    cloudConfigured: bool
