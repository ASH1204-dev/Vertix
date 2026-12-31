import asyncio
import logging
import re
from contextlib import suppress
from time import perf_counter
from uuid import UUID

from .errors import VertixError
from .extraction import extract
from .schemas import Event, Process
from .transform_extract import transform

log = logging.getLogger('vertix.jobs')
CONSENT_VERSION = 'non-sensitive-v1'
SENSITIVE_TEXT = re.compile(
    r'\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b|\b\d{3}-\d{2}-\d{4}\b|'
    r'\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b|\b(?:\d[ -]?){13,19}\b|'
    r'\b(?:api key|secret key|password|passport number|routing number|bank account|medical record)\s*[:#=]\s*\S+',
    re.IGNORECASE,
)


def assert_non_sensitive(pages, instruction):
    if any(SENSITIVE_TEXT.search(text) for text in [instruction or '', *(page.text for page in pages)]):
        raise VertixError('This source may contain sensitive information. Use Local Mode, or upload a redacted copy.')


class Worker:
    def __init__(self, store, parser, provider, settings):
        self.store = store
        self.parser = parser
        self.provider = provider
        self.settings = settings
        self.wakeup = asyncio.Event()

    def notify(self):
        self.wakeup.set()

    async def run(self):
        while True:
            self.wakeup.clear()
            job = self.store.take_job()
            if not job:
                await self.wakeup.wait()
                continue
            await self.process(job)

    async def run_hosted(self, runtime):
        while True:
            lease = runtime.leadership()
            entered = False
            try:
                leader = await asyncio.to_thread(lease.__enter__)
                entered = True
                if leader is not None:
                    await asyncio.to_thread(runtime.recover_jobs)
                    while True:
                        self.wakeup.clear()
                        await asyncio.to_thread(leader.execute, 'select 1')
                        owner = await asyncio.to_thread(runtime.next_account, 'queued')
                        if not owner:
                            with suppress(TimeoutError):
                                await asyncio.wait_for(self.wakeup.wait(), 2)
                            continue
                        store = runtime.account(owner['owner_id'])
                        job = await asyncio.to_thread(store.take_job)
                        if job:
                            claimed = runtime.account(owner['owner_id'], (job['id'], job['claim_token']))
                            await self.process(job, claimed)
            except asyncio.CancelledError:
                raise
            except Exception as error:
                log.error('Online scheduler paused with %s', type(error).__name__)
            finally:
                if entered:
                    await asyncio.to_thread(lease.__exit__, None, None, None)
            await asyncio.sleep(3)

    async def process(self, job, hosted_store=None):
        job_id = job['id']
        document_id = job['document_id']
        store = hosted_store or self.store
        pending = None
        event_changed = asyncio.Event()

        async def call(method, *args):
            return await asyncio.to_thread(method, *args) if hosted_store else method(*args)

        def progress(event: Event):
            nonlocal pending
            if hosted_store:
                pending = event
                event_changed.set()
            else:
                store.progress(job_id, event)

        async def publish():
            while True:
                await event_changed.wait()
                event_changed.clear()
                try:
                    await call(store.progress, job_id, pending)
                except Exception as error:
                    log.warning('Online job progress could not be stored (%s)', type(error).__name__)

        reporter = asyncio.create_task(publish()) if hosted_store else None
        try:
            start = perf_counter()
            progress(Event(stage='Parse', progress=8, message='Opening the source document.'))
            request = Process.model_validate_json(job['request'])
            async with asyncio.timeout(self.settings.job_timeout):
                prior = await call(store.report, document_id) if request.transformTo else None
                if prior:
                    pages = prior.pages
                else:
                    async with store.source_path(document_id) as path:
                        pages = await self.parser.extract(path, job['mime'], progress)
                if self.settings.mode == 'online':
                    if hosted_store and job['consent_version'] != CONSENT_VERSION:
                        raise VertixError('Confirm external AI processing before submitting this source.', 403)
                    assert_non_sensitive(pages, request.instruction)
                if request.transformTo:
                    draft = await transform(pages, request.transformTo, self.provider, self.settings, progress)
                else:
                    report = await extract(UUID(document_id), pages, request, self.provider, self.settings, start, progress)
            if request.transformTo:
                await call(store.finish_transformation, job_id, document_id, draft)
            else:
                await call(store.finish, job_id, report)
            log.info('Completed job %s in %d ms', job_id, round((perf_counter() - start) * 1000))
        except TimeoutError:
            await call(store.fail, job_id, 'This job exceeded its time limit. Split the document before retrying.')
            log.warning('Job %s exceeded its time limit', job_id)
        except VertixError as error:
            await call(store.fail, job_id, str(error))
            log.warning('Job %s stopped during processing (%s)', job_id, error.status)
        except asyncio.CancelledError:
            await call(store.fail, job_id, 'The server stopped before processing finished. Start it again from the document.')
            raise
        except Exception as error:
            await call(store.fail, job_id, 'An unexpected error stopped this job. Retry with a smaller document.')
            log.error('Job %s stopped with %s', job_id, type(error).__name__)
        finally:
            if reporter:
                reporter.cancel()
                with suppress(asyncio.CancelledError):
                    await reporter
