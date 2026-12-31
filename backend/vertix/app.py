import asyncio
import csv
import io
import logging
import shutil
from contextlib import AsyncExitStack, asynccontextmanager, suppress
from ipaddress import ip_address
from typing import Annotated, Literal
from types import SimpleNamespace
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, FastAPI, File, HTTPException, Query, Request, Response, Security, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import FileResponse, JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.staticfiles import StaticFiles
from starlette.datastructures import Headers, MutableHeaders
from starlette.middleware.cors import CORSMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .cloud import Cloud
from .drafts import DraftPage, DraftSummary, ExpectedRevision, NewDraft, RenameDraft, SaveDraft, SavedDraft, Sort
from .config import API, ORIGINS, ROOT, Settings
from .errors import VertixError
from .groq import GROQ_ORIGIN, Groq
from .guest import PREFIX, SESSION, GuestSessions, active_guest
from .jobs import CONSENT_VERSION, Worker
from .ollama import Ollama
from .presentation_api import Studio, router as presentation_router
from .parsing import Parser, file_type, safe_name
from .schemas import (Answer, CloudDocument, Consent, Document, DocumentPage, Fields, Health, Job, JobCreated, Models,
                      OCRStatus, Paste, PlaygroundResult, Process, Prompt, Report, ReviewInput, Status, Storage)
from .store import Store
from .transform_calculate import calculate
from .transform_export import MIME, render_export, safe_csv as spreadsheet_cell
from .transform_types import Draft, Target, blank

router = APIRouter(prefix=API)
router.include_router(presentation_router)
bearer = HTTPBearer(auto_error=False)


class WorkspaceRequests:
    def __init__(self, app, max_body: int, *, online=False, origins=ORIGINS):
        self.app = app
        self.max_body = max_body
        self.online = online
        self.origins = origins

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http':
            return await self.app(scope, receive, send)

        started = False

        async def protected_send(message):
            nonlocal started
            if message['type'] == 'http.response.start':
                started = True
                outgoing = MutableHeaders(scope=message)
                outgoing['cache-control'] = 'no-store'
                outgoing['x-content-type-options'] = 'nosniff'
                outgoing['referrer-policy'] = 'no-referrer'
                outgoing['x-frame-options'] = 'DENY'
            await send(message)

        peer = scope.get('client')
        try:
            local = bool(peer and ip_address(peer[0]).is_loopback)
        except ValueError:
            local = False
        if not self.online and not local:
            return await JSONResponse({'detail': 'This API is available only on the local machine.'}, 403)(scope, receive, protected_send)

        headers = Headers(scope=scope)
        origin = headers.get('origin')

        async def reject(detail: str, status: int):
            cors = {'access-control-allow-origin': origin, 'vary': 'Origin'} if origin in self.origins else {}
            return await JSONResponse({'detail': detail}, status, headers=cors)(scope, receive, protected_send)

        if (origin is not None and origin not in self.origins) or (origin is None and headers.get('sec-fetch-site') == 'cross-site'):
            return await reject('This browser origin is not allowed.', 403)
        declared = headers.get('content-length')
        if declared is not None and (not declared.isdecimal() or len(declared) > 14 or int(declared) > self.max_body):
            return await reject('The request exceeds the workspace size limit.', 413)

        received = 0
        body_limit = self.max_body
        guest_upload_deadline = None

        async def capped_receive():
            nonlocal received, guest_upload_deadline
            if guest_upload_deadline is None:
                message = await receive()
            else:
                try:
                    async with asyncio.timeout_at(guest_upload_deadline):
                        message = await receive()
                except TimeoutError:
                    raise HTTPException(408, 'The upload timed out. Try again.') from None
            if not message.get('more_body'):
                guest_upload_deadline = None
            received += len(message.get('body', b''))
            if received > body_limit:
                raise HTTPException(413, 'The request exceeds the workspace size limit.')
            return message

        try:
            public_health = scope['path'] == API + '/health' and scope['method'] == 'GET'
            preflight = scope['method'] == 'OPTIONS' and origin in self.origins and headers.get('access-control-request-method')
            if self.online and not public_health and not preflight:
                guests = scope['app'].state.guests
                if guests and scope['path'] == SESSION and scope['method'] == 'POST':
                    if origin not in self.origins or 'authorization' in headers:
                        return await reject('Open a guest session from the creation page.', 403)
                    if headers.get('content-type', '').partition(';')[0].strip().lower() != 'application/json':
                        return await reject('A JSON request is required.', 415)
                    body_limit = 512
                    guest_upload_deadline = asyncio.get_running_loop().time() + 10
                    return await self.app(scope, capped_receive, protected_send)
                scheme, _, token = headers.get('authorization', '').partition(' ')
                if scheme.lower() != 'bearer' or not token or len(token) > 8192:
                    return await reject('Sign in before using the online workspace.', 401)
                try:
                    if token.startswith(PREFIX):
                        if not guests:
                            return await reject('Guest access is unavailable.', 401)
                        if origin not in self.origins:
                            return await reject('Use the guest session from the creation page.', 403)
                        if scope['path'] not in (API + '/documents', API + '/presentations/pdf'):
                            body_limit = min(self.max_body, 640 * 1024)
                        guest_upload_deadline = asyncio.get_running_loop().time() + 45
                        async with guests.access(scope, token):
                            return await self.app(scope, capped_receive, protected_send)
                    owner, _ = await scope['app'].state.hosted_auth.user(token)
                except VertixError as error:
                    return await reject(str(error), error.status)
                scope['vertix.owner'] = owner
            return await self.app(scope, capped_receive, protected_send)
        except Exception as error:
            if started:
                raise
            logging.getLogger('vertix').error('Vertix API request failed with %s', type(error).__name__)
            return await reject('The server could not complete this operation.', 500)


def services(request: Request):
    state = request.app.state
    if guest := request.scope.get('vertix.guest'):
        return SimpleNamespace(store=guest.store, settings=state.settings,
                               provider=state.provider, parser=state.parser, worker=guest.worker, cloud=None)
    owner = request.scope.get('vertix.owner')
    if owner is not None:
        return SimpleNamespace(store=state.hosted.account(owner), settings=state.settings,
                               provider=state.provider, parser=state.parser, worker=state.worker, cloud=None)
    return state


Services = Annotated[object, Depends(services)]
Credentials = Annotated[HTTPAuthorizationCredentials | None, Security(bearer)]


@router.get('/health', tags=['Runtime'])
def health(state: Services) -> Health:
    database = state.hosted if state.settings.mode == 'online' else state.store
    try:
        with database.connect() as db:
            db.execute('select 1').fetchone()
    except Exception:
        raise VertixError('Workspace persistence is unavailable.', 503) from None
    return Health()


@router.get('/status', tags=['Runtime'])
async def status(state: Services) -> Status:
    result = await state.provider.status()
    online = state.settings.mode == 'online'
    return Status(model=result.available, auth=online or bool(state.cloud), cloud=online or bool(state.cloud))


@router.get('/ollama/status', tags=['Runtime'])
async def ollama_status(state: Services) -> Models:
    if state.settings.mode == 'online':
        return Models(available=False, model=state.settings.model, models=[])
    return await state.provider.status()


@router.get('/models', tags=['Runtime'])
async def models(state: Services) -> Models:
    return await state.provider.status()


@router.get('/ocr/status', tags=['Runtime'])
async def ocr_status(state: Services) -> OCRStatus:
    return await state.parser.status()


@router.get('/storage', tags=['Runtime'])
async def storage(state: Services) -> Storage:
    """Report local SQLite persistence with the legacy storage capability flag."""
    if state.settings.mode == 'online':
        return Storage(persistence='supabase', cloudConfigured=True)
    return Storage(cloudConfigured=bool(state.cloud))


@router.get('/evaluation', tags=['Runtime'])
async def evaluation() -> list[dict]:
    """Return recorded evaluation runs. The local engine starts with none."""
    return []


@router.post('/documents', status_code=201, tags=['Documents'])
async def upload(document: Annotated[UploadFile, File()], state: Services, response: Response) -> Document:
    try:
        content = await document.read(state.settings.max_upload_bytes + 1)
    finally:
        await document.close()
    if len(content) > state.settings.max_upload_bytes:
        raise VertixError('The file exceeds the configured upload size limit.', 413)
    mime = file_type(content, document.filename or '', document.content_type)
    if mime == 'text/plain' and len(content.decode('utf-8-sig')) > state.settings.max_text_chars:
        raise VertixError('The text file exceeds the configured text limit.', 413)
    await state.parser.inspect(content, mime)
    result = await asyncio.to_thread(state.store.ingest, safe_name(document.filename or '', 'Document'), mime, content)
    if result.duplicate:
        response.status_code = 200
    return result


@router.post('/documents/text', status_code=201, tags=['Documents'])
def paste(payload: Paste, state: Services, response: Response) -> Document:
    if len(payload.text) > state.settings.max_text_chars:
        raise VertixError('The pasted text exceeds the configured text limit.', 413)
    content = payload.text.replace('\r\n', '\n').replace('\r', '\n').encode('utf-8')
    result = state.store.ingest(safe_name(payload.name, 'Pasted text'), 'text/plain', content)
    if result.duplicate:
        response.status_code = 200
    return result


@router.get('/documents', tags=['Documents'])
def history(state: Services, limit: Annotated[int, Query(ge=1, le=50)] = 20,
                  offset: Annotated[int, Query(ge=0, le=100_000)] = 0) -> DocumentPage:
    documents = state.store.history(limit + 1, offset)
    return DocumentPage(items=documents[:limit], nextOffset=offset + limit if len(documents) > limit else None)


@router.get('/documents/{document_id}', tags=['Documents'])
def document(document_id: UUID, state: Services) -> Document:
    return state.store.get(str(document_id))


@router.get('/documents/{document_id}/source', tags=['Documents'], response_class=FileResponse)
def source(document_id: UUID, state: Services) -> Response:
    identifier = str(document_id)
    safety = {'Content-Security-Policy': "sandbox; default-src 'none'"}
    if state.settings.mode == 'online':
        mime, content = state.store.source(identifier)
        return Response(content, media_type=mime, headers=safety | {'Content-Disposition': 'attachment'})
    entry = state.store.source_metadata(identifier)
    path = state.store.path(identifier)
    if not path.is_file():
        raise VertixError('The local source file is missing.', 404)
    return FileResponse(path, media_type=entry['mime'], filename=entry['name'], headers=safety)


@router.delete('/documents/{document_id}', status_code=204, tags=['Documents'])
def delete(document_id: UUID, state: Services) -> Response:
    state.store.delete(str(document_id))
    return Response(status_code=204)


@router.post('/documents/{document_id}/process', status_code=202, tags=['Processing'])
async def process(document_id: UUID, request: Request, state: Services, payload: Process | None = None) -> JobCreated:
    await require_processing_consent(request, state)
    identifier = await asyncio.to_thread(state.store.enqueue, str(document_id), payload or Process(), state.settings.max_queued)
    state.worker.notify()
    return JobCreated(jobId=identifier)


@router.post('/documents/{document_id}/transform/{target}', status_code=202, tags=['Transformation'])
async def create_transformation(document_id: UUID, target: Target, request: Request, state: Services) -> JobCreated:
    await require_processing_consent(request, state)
    identifier = await asyncio.to_thread(state.store.enqueue, str(document_id), Process(transformTo=target), state.settings.max_queued)
    state.worker.notify()
    return JobCreated(jobId=identifier)


async def require_processing_consent(request: Request, state: Services):
    if state.settings.mode == 'online':
        if request.headers.get('x-vertix-ai-consent') != CONSENT_VERSION:
            raise VertixError('Confirm that Groq may process this non-sensitive document.', 403)
        await state.provider.require_model(state.settings.inference_model)


@router.get('/transformations/templates/{target}', tags=['Transformation'])
async def transformation_template(target: Target) -> Draft:
    return calculate(blank(target))


@router.post('/transformations/validate', tags=['Transformation'])
def validate_transformation(payload: Draft) -> Draft:
    return calculate(payload)


@router.post('/transformations/export/{format}', tags=['Transformation'])
def export_transformation(format: Literal['pdf','png','jpeg','docx','csv','json','txt'], payload: Draft,
                          page: Annotated[int, Query(ge=1, le=2000)] = 1) -> Response:
    ext = 'jpg' if format == 'jpeg' else format
    page_suffix = f'-page-{page}' if format in {'png', 'jpeg'} else ''
    draft = calculate(payload)
    flag = '-draft' if draft.incomplete else ''
    data = render_export(draft, format, page)
    name = f'{payload.target}{flag}{page_suffix}.{ext}'
    return Response(data, media_type=MIME[format], headers={'Content-Disposition': f'attachment; filename="{name}"'})


@router.get('/drafts', tags=['Document history'])
def draft_history(state: Services, query: Annotated[str, Query(max_length=120)] = '', target: Target | None = None,
                  sort: Sort = 'modified', limit: Annotated[int, Query(ge=1, le=50)] = 20,
                  offset: Annotated[int, Query(ge=0, le=100_000)] = 0) -> DraftPage:
    return state.store.drafts.list(query, target, sort, limit, offset)


@router.post('/drafts', status_code=201, tags=['Document history'])
def new_draft(payload: NewDraft, state: Services) -> SavedDraft:
    return state.store.drafts.new(payload)


@router.get('/drafts/{draft_id}', tags=['Document history'])
def open_draft(draft_id: UUID, state: Services) -> SavedDraft:
    return state.store.drafts.get(draft_id)


@router.post('/drafts/{draft_id}/save', tags=['Document history'])
def save_draft(draft_id: UUID, payload: SaveDraft, state: Services) -> SavedDraft:
    return state.store.drafts.save(draft_id, payload)


@router.post('/drafts/{draft_id}/rename', tags=['Document history'])
def rename_draft(draft_id: UUID, payload: RenameDraft, state: Services) -> DraftSummary:
    return state.store.drafts.rename(draft_id, payload)


@router.post('/drafts/{draft_id}/duplicate', status_code=201, tags=['Document history'])
def duplicate_draft(draft_id: UUID, payload: ExpectedRevision, state: Services) -> DraftSummary:
    return state.store.drafts.duplicate(draft_id, payload)


@router.delete('/drafts/{draft_id}', status_code=204, tags=['Document history'])
def remove_draft(draft_id: UUID, revision: Annotated[int, Query(ge=1)], state: Services) -> Response:
    state.store.drafts.remove(draft_id, revision)
    return Response(status_code=204)


@router.post('/drafts/{draft_id}/export/{format}', tags=['Document history'])
def export_saved_draft(draft_id: UUID, format: Literal['pdf','png','jpeg','docx','csv','json','txt'],
                       payload: ExpectedRevision, state: Services,
                       page: Annotated[int, Query(ge=1, le=2000)] = 1) -> Response:
    record = state.store.drafts.get(draft_id)
    if record.revision != payload.revision:
        raise VertixError('The saved revision changed. Open the latest version before exporting.', 409)
    data = render_export(calculate(record.draft), format, page)
    state.store.drafts.exported(draft_id, record.revision)
    extension = 'jpg' if format == 'jpeg' else format
    return Response(data, media_type=MIME[format], headers={'Content-Disposition': f'attachment; filename="vertix-{draft_id}.{extension}"'})


@router.get('/jobs/{job_id}', tags=['Processing'])
def job(job_id: UUID, state: Services) -> Job:
    return state.store.job(str(job_id))


@router.post('/jobs/{job_id}/cancel', tags=['Processing'])
def cancel(job_id: UUID, state: Services) -> Job:
    state.store.cancel(str(job_id))
    return state.store.job(str(job_id))


@router.get('/documents/{document_id}/extraction', tags=['Processing'], response_model=Fields,
            responses={204: {'description': 'Processing has not produced an extraction yet.'}})
def extraction(document_id: UUID, state: Services):
    result = state.store.report(str(document_id))
    return result.fields if result else Response(status_code=204)


@router.get('/documents/{document_id}/report', tags=['Processing'], response_model=Report,
            responses={204: {'description': 'Processing has not produced an extraction yet.'}})
def report(document_id: UUID, state: Services):
    result = state.store.report(str(document_id))
    return result or Response(status_code=204)


@router.post('/documents/{document_id}/reviews', status_code=204, tags=['Reviews'])
def review(document_id: UUID, payload: ReviewInput, state: Services) -> Response:
    state.store.review(str(document_id), payload)
    return Response(status_code=204)


def export_report(state, document_id):
    result = state.store.report(str(document_id))
    if not result:
        raise VertixError('Process this document before exporting results.', 409)
    return result


def attachment(document_id, extension):
    return {'Content-Disposition': f'attachment; filename="vertix-{document_id}.{extension}"'}


@router.get('/documents/{document_id}/export.json', tags=['Export'], response_class=JSONResponse)
def export_json(document_id: UUID, state: Services):
    result = export_report(state, document_id).model_dump(mode='json')
    result['reviews'] = [review.model_dump(mode='json') for review in state.store.get(str(document_id)).reviews]
    return JSONResponse(result, headers=attachment(document_id, 'json'))


def flat_fields(data, prefix=''):
    if isinstance(data, dict):
        for key, value in data.items():
            yield from flat_fields(value, f'{prefix}.{key}' if prefix else key)
    elif isinstance(data, list):
        for index, value in enumerate(data):
            yield from flat_fields(value, f'{prefix}.{index}')
    else:
        yield prefix, data


@router.get('/documents/{document_id}/export.csv', tags=['Export'], responses={200: {'content': {'text/csv': {}}}})
def export_csv(document_id: UUID, state: Services) -> Response:
    result = export_report(state, document_id)
    buffer = io.StringIO(newline='')
    writer = csv.writer(buffer)
    writer.writerow(['field', 'value', 'status', 'source_page', 'source_quote'])
    for field, value in flat_fields(result.data.model_dump() | {'custom': [entry.model_dump() for entry in result.custom]}):
        reference = result.evidence.get(field)
        writer.writerow(map(spreadsheet_cell, [field, value, result.fieldStatus.get(field, ''), reference.page if reference else '', reference.quote if reference else '']))
    reviews = state.store.get(str(document_id)).reviews
    if reviews:
        for field, value in reviews[-1].fields.model_dump().items():
            writer.writerow([f'review.{field}', spreadsheet_cell(value), reviews[-1].decision, '', ''])
    return Response(buffer.getvalue(), media_type='text/csv', headers=attachment(document_id, 'csv'))


@router.post('/playground', tags=['Runtime'])
async def playground(payload: Prompt, state: Services) -> PlaygroundResult:
    if state.settings.mode == 'online':
        raise VertixError('The playground is available in Local Mode.', 404)
    model = payload.model or state.settings.model
    if state.provider.slot.locked():
        raise VertixError('The local model is busy. Retry after the current inference finishes.', 429)
    await state.provider.require_model(model)
    result, elapsed = await state.provider.structured(model, Answer, 'You are the Vertix local AI playground. Give a concise answer in the JSON answer field.', payload.prompt, wait=False)
    return PlaygroundResult(answer=result.answer, model=model, latencyMs=elapsed)


def cloud_access(state, credentials):
    if not state.cloud:
        raise VertixError('Cloud sync is disabled. Configure the Supabase project first.', 503)
    if not credentials or len(credentials.credentials) > 8192:
        raise VertixError('A valid Supabase bearer token is required.', 401)
    return credentials.credentials


@router.post('/documents/{document_id}/cloud-sync', tags=['Cloud'])
async def sync(document_id: UUID, payload: Consent, state: Services, credentials: Credentials) -> CloudDocument:
    token = cloud_access(state, credentials)
    data = state.store.get(str(document_id))
    path = state.store.path(str(document_id))
    if not path.is_file():
        raise VertixError('The local file is missing.', 409)
    return await state.cloud.sync(data, path, token)


@router.delete('/documents/{document_id}/cloud-sync', status_code=204, tags=['Cloud'])
async def delete_cloud(document_id: UUID, state: Services, credentials: Credentials) -> Response:
    token = cloud_access(state, credentials)
    await state.cloud.remove(document_id, token)
    return Response(status_code=204)


def create_app(config: Settings | None = None, ollama_transport=None, cloud_transport=None, *,
               groq_transport=None, storage_transport=None, hosted_connection_options=None):
    settings = config or Settings()
    online = settings.mode == 'online'

    @asynccontextmanager
    async def lifespan(application):
        state = application.state
        state.settings = settings
        state.parser = Parser(settings)
        state.studio = Studio(settings)
        if state.parser.scratch.is_dir():
            for folder in state.parser.scratch.iterdir():
                if not folder.name.startswith(('intake-', 'online-', 'guest-') if online else ('intake-',)):
                    continue
                if folder.is_dir() and not folder.is_symlink():
                    shutil.rmtree(folder, ignore_errors=True)
        async with AsyncExitStack() as stack:
            cloud_client = await stack.enter_async_context(httpx.AsyncClient(
                base_url=settings.supabase_url or '', trust_env=False, transport=cloud_transport, timeout=10,
            ))
            verified = Cloud(cloud_client, settings.supabase_publishable_key.get_secret_value()) if settings.supabase_url else None
            if online:
                from .hosted import HostedDatabase, RuntimeStorage

                key = settings.groq_api_key.get_secret_value() if settings.groq_api_key else ''
                groq_client = await stack.enter_async_context(httpx.AsyncClient(
                    base_url=GROQ_ORIGIN, headers={'Authorization': f'Bearer {key}'} if key else {},
                    timeout=settings.model_timeout, trust_env=False, transport=groq_transport,
                ))
                storage_client = stack.enter_context(httpx.Client(
                    base_url=settings.supabase_url, headers={'apikey': settings.supabase_storage_secret.get_secret_value()},
                    trust_env=False, timeout=15, transport=storage_transport,
                ))
                state.hosted_auth = verified
                state.cloud = None
                state.hosted = HostedDatabase(settings, RuntimeStorage(storage_client, settings.max_upload_bytes), hosted_connection_options)
                state.hosted.pool.open()
                stack.callback(state.hosted.pool.close)
                try:
                    await asyncio.to_thread(state.hosted.verify)
                except Exception as error:
                    raise RuntimeError(f'Hosted PostgreSQL is unavailable. Check the runtime role, TLS, and migration ({type(error).__name__}).') from None

                async def reserve(tokens):
                    visit = active_guest.get()
                    if visit:
                        visit.check_budget(tokens)
                    await asyncio.to_thread(state.hosted.reserve_inference, tokens)
                    if visit:
                        visit.usage['requests'] += 1
                        visit.usage['tokens'] += tokens

                state.provider = Groq(settings, groq_client, reserve)
                state.worker = Worker(None, state.parser, state.provider, settings)
                state.guests = GuestSessions(state) if settings.guest_enabled else None
                if state.guests:
                    await stack.enter_async_context(state.guests.lifespan())
                # Never attempt to claim or recover production jobs in a shared preview.
                task = None if settings.preview_mode else asyncio.create_task(state.worker.run_hosted(state.hosted))
            else:
                state.store = Store(settings.data_dir)
                state.store.initialize()
                client = await stack.enter_async_context(httpx.AsyncClient(
                    base_url=settings.ollama_url, trust_env=False, transport=ollama_transport, timeout=settings.model_timeout,
                ))
                state.cloud = verified
                state.provider = Ollama(settings, client)
                state.worker = Worker(state.store, state.parser, state.provider, settings)
                task = asyncio.create_task(state.worker.run())
            try:
                yield
            finally:
                if task:
                    task.cancel()
                    with suppress(asyncio.CancelledError):
                        await task

    application = FastAPI(title='Vertix Processing API', version='1.0.0', lifespan=lifespan,
                          docs_url=None, redoc_url=None, openapi_url=None if online else '/openapi.json')
    application.include_router(router)
    if online and settings.guest_enabled:
        @application.post(SESSION)
        async def issue_session(request: Request, payload: dict):
            if payload:
                raise VertixError('Use an empty session request.')
            return await request.app.state.guests.issue(request.client.host if request.client else None)

        @application.delete(SESSION, status_code=204)
        async def close_session(request: Request) -> Response:
            if 'vertix.guest' not in request.scope:
                raise VertixError('A guest session is required.', 403)
            request.app.state.guests.revoke(request.headers['authorization'].partition(' ')[2])
            return Response(status_code=204)
    origins = [settings.frontend_origin] if online else list(ORIGINS)
    application.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=['GET', 'POST', 'DELETE'],
                               allow_headers=['Authorization', 'Content-Type', 'X-Vertix-AI-Consent'])
    application.add_middleware(WorkspaceRequests, max_body=settings.max_upload_bytes + 131_072, online=online, origins=origins)
    application.add_middleware(TrustedHostMiddleware, allowed_hosts=[settings.public_host] if online else ['127.0.0.1', 'localhost'],
                               www_redirect=False)
    assets = ROOT / '.swagger' / 'node_modules' / 'swagger-ui-dist'
    if not online and assets.is_dir():
        application.mount('/docs-assets', StaticFiles(directory=assets), name='docs-assets')

    @application.get('/docs', include_in_schema=False)
    async def docs():
        if online:
            raise VertixError('Documentation is available in Local Mode.', 404)
        if not assets.is_dir():
            raise VertixError('Swagger assets are missing. Run backend/setup.ps1.', 503)
        return get_swagger_ui_html(openapi_url='/openapi.json', title='Vertix API', swagger_js_url='/docs-assets/swagger-ui-bundle.js',
                                   swagger_css_url='/docs-assets/swagger-ui.css', swagger_favicon_url='/docs-assets/favicon-32x32.png',
                                   swagger_ui_parameters={'validatorUrl': None, 'persistAuthorization': False})

    @application.exception_handler(VertixError)
    async def friendly_error(request: Request, exc: VertixError):
        return JSONResponse({'detail': str(exc)}, status_code=exc.status)

    @application.exception_handler(RequestValidationError)
    async def invalid_request(request: Request, exc: RequestValidationError):
        detail = [{'loc': error['loc'], 'type': error['type'], 'msg': 'Invalid or missing request value.'} for error in exc.errors()]
        return JSONResponse({'detail': detail}, status_code=422)

    return application


app = create_app()
