import asyncio
import tempfile
from pathlib import Path
from time import monotonic

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from .chapters import Batch, Lesson, chapters
from .errors import VertixError
from .jobs import CONSENT_VERSION
from .parsing import file_type
from .presentation_media import Resources, Search
from .presentations import Compose, Passage, Plan, Slide, Step, compose, passages, plan, understand
from .schemas import Page


class Studio:
    def __init__(self, settings):
        self.resources = Resources(settings.youtube_api_key)
        self.slot = asyncio.Lock()
        self.clock = monotonic()
        self.remaining = 90

    def admit(self):
        if monotonic() - self.clock >= 60:
            self.clock = monotonic()
            self.remaining = 90
        if self.remaining <= 0 or self.slot.locked():
            raise VertixError('Presentation processing is busy. Retry in a moment.', 429)
        self.remaining -= 1


async def access(request: Request):
    state = request.app.state
    if state.settings.mode == 'online' and request.headers.get('x-vertix-ai-consent') != CONSENT_VERSION:
        raise VertixError('Consent is required for online processing.', 403)
    state.studio.admit()


router = APIRouter(prefix='/presentations', tags=['Presentation Studio'], dependencies=[Depends(access)])


class Notes(BaseModel):
    text: str = Field(min_length=1, max_length=140000)


async def operation(request, action, payload, ai=True):
    state = request.app.state
    async with state.studio.slot:
        async def run():
            if ai:
                await state.provider.require_model(state.settings.inference_model)
            return await action(state, payload)
        task = asyncio.create_task(run())
        try:
            async with asyncio.timeout(175):
                while not task.done():
                    await asyncio.wait({task}, timeout=.3)
                    if await request.is_disconnected():
                        raise VertixError('Presentation cancelled.', 499)
                return task.result()
        except TimeoutError:
            raise VertixError('The operation timed out. Use a smaller source or retry.', 504) from None
        finally:
            if not task.done():
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)


async def read_pdf(state, path):
    parser = state.parser
    if parser.slot.locked():
        raise VertixError('Document reader is busy. Retry shortly.', 429)
    pages = await parser.run('study', path, 'application/pdf', lambda _: None, page_cap=35, text_cap=140000)
    return passages(pages)


@router.post('/pdf')
async def pdf(request: Request):
    state = request.app.state
    limit = min(state.settings.max_upload_bytes, 8*1024*1024)
    scratch = state.parser.scratch
    scratch.mkdir(mode=0o700, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='intake-', dir=scratch) as folder:
        path = Path(folder) / 'source.pdf'
        try:
            async with asyncio.timeout(45):
                with path.open('wb') as target:
                    async for chunk in request.stream():
                        if target.tell()+len(chunk) > limit:
                            raise VertixError(f'Choose a PDF under {limit//1048576} MB.', 413)
                        target.write(chunk)
        except TimeoutError:
            raise VertixError('The upload timed out. Retry on a stable connection.', 408) from None
        with path.open('rb') as source:
            file_type(source.read(16), 'material.pdf', 'application/pdf')
        return await operation(request, read_pdf, path, ai=False)


@router.post('/notes')
async def notes(body: Notes):
    return [
        p.model_copy(update={'page': 0}) for p in passages([Page(page=1, text=body.text, source='pasted')])]


@router.post('/understand')
async def analyze(request: Request, item: Passage):
    return await operation(request, understand, item)


@router.post('/outline')
async def outline(request: Request, item: Plan) -> list[Step]:
    return await operation(request, plan, item)


@router.post('/compose')
async def write(request: Request, item: Compose) -> Slide:
    return await operation(request, compose, item)


@router.post('/chapters')
async def lesson_group(request: Request, item: Batch) -> list[Lesson]:
    return await operation(request, chapters, item)


@router.post('/resources')
async def resources(request: Request, item: Search):
    return await request.app.state.studio.resources.lookup(item)
