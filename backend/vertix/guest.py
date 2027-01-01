"""Short-lived, process-local working copies. Guests have no hosted owner."""
import asyncio
import logging
import re
import secrets
import shutil
import tempfile
from collections import Counter, deque
from contextlib import asynccontextmanager
from contextvars import ContextVar
from pathlib import Path
from time import monotonic

from .config import API
from .errors import VertixError
from .jobs import Worker
from .store import Store

SESSION = API + '/guest/session'
PREFIX = 'guest_'
LIFETIME = 30 * 60
MAX_ACTIVE = 12
EXPIRED = 'This temporary session ended. Start a new session and upload your source again.'

# Only opt in actions used by the two creation tools. Independent of hosted
# permissions: new private routes must never become guest-accessible by default.
ID = r'[0-9a-fA-F-]{36}'
READ = re.compile(
    rf'/documents(?:/{ID}(?:/(?:source|report|extraction|export\.(?:json|csv)))?)?'
    rf'|/jobs/{ID}|/drafts/{ID}|/transformations/templates/[a-z]+|/status|/ocr/status'
)
WRITE = re.compile(
    rf'/documents(?:/text|/{ID}/(?:process|reviews|transform/[a-z]+))?'
    rf'|/jobs/{ID}/cancel|/transformations/(?:validate|export/[a-z]+)'
    rf'|/drafts(?:/{ID}/(?:save|rename|export/[a-z]+))?'
    r'|/presentations/(?:pdf|notes|understand|outline|compose|chapters|resources)'
)
REMOVE = re.compile(rf'/(?:documents|drafts)/{ID}|/guest/session')
ROUTES = {'GET': READ, 'POST': WRITE, 'DELETE': REMOVE}


class TemporaryStore(Store):
    source_status = 'Online file'
    saved_message = 'Extraction complete. This guest copy expires automatically.'

    def source(self, identifier):
        row = self.source_metadata(identifier)
        return row['mime'], self.path(identifier).read_bytes()


class GuestWorker(Worker):
    def __init__(self, store, state, gate):
        super().__init__(store, state.parser, state.provider, state.settings)
        self.gate = gate

    async def process(self, job):
        async with self.gate:
            await super().process(job)


class Visit:
    def __init__(self, store, state, gate):
        self.store = store
        self.worker = GuestWorker(store, state, gate)
        self.task = None
        self.expires = monotonic() + LIFETIME
        self.requests = deque()
        self.usage = Counter()
        self.active = 0
        self.idle = asyncio.Event()
        self.idle.set()

    def charge(self, name, limit):
        if self.usage[name] >= limit:
            raise VertixError(f'Temporary {name} limit reached. Sign in or try again later.', 429)
        self.usage[name] += 1

    def check_budget(self, tokens):
        if monotonic() >= self.expires or self.usage['requests'] >= 24 or self.usage['tokens'] + tokens > 85_000:
            raise VertixError('Temporary AI budget reached. Sign in or try again later.', 429)

    def admit(self, method, path, now):
        route = ROUTES.get(method)
        if not route or not route.fullmatch(path):
            raise VertixError('Sign in to use this private workspace action.', 403)
        if method == 'DELETE' and path == '/guest/session':
            return
        while self.requests and self.requests[0] <= now - 60:
            self.requests.popleft()
        if self.active >= 4 or len(self.requests) >= 140:
            raise VertixError('Too many temporary requests. Try again shortly.', 429)
        self.requests.append(now)
        if method == 'POST':
            if path in ('/documents', '/documents/text', '/presentations/pdf'):
                self.charge('upload', 3)
            if path.endswith('/process') or '/transform/' in path:
                self.charge('processing', 5)
            if path == '/drafts':
                self.charge('draft', 6)
            if path.startswith('/presentations/'):
                self.charge('presentation step', 45)
            if path == '/presentations/resources':
                self.charge('media search', 12)
            if path.endswith('/reviews'):
                self.charge('review', 30)
            if '/export/' in path:
                self.charge('export', 20)


# The request task and guest worker pass this context to Groq's shared,
# serial reservation callback. No session state is written to the meter.
active_guest: ContextVar[Visit | None] = ContextVar('active_guest', default=None)


class GuestSessions:
    def __init__(self, state):
        self.state = state
        self.directory = state.parser.scratch
        self.visits = {}
        self.opened = deque()
        self.gate = asyncio.Lock()
        self.exporting = False
        self.disposing = set()

    async def issue(self, peer):
        now = monotonic()
        while self.opened and self.opened[0][0] <= now - 900:
            self.opened.popleft()
        # The peer comes from the socket, never a caller-supplied forwarding
        # header. Behind a proxy the shared cap is intentionally conservative.
        if (len(self.visits) + len(self.disposing) >= MAX_ACTIVE or len(self.opened) >= 36
                or sum(address == peer for _, address in self.opened) >= 12):
            raise VertixError('Temporary workspaces are busy. Try again later or sign in.', 429)
        self.opened.append((now, peer))
        token = PREFIX + secrets.token_urlsafe(32)
        directory = tempfile.mkdtemp(prefix='guest-', dir=self.directory)
        store = TemporaryStore(Path(directory))
        visit = Visit(store, self.state, self.gate)
        self.visits[token] = visit
        try:
            await asyncio.to_thread(store.initialize)
            visit.task = asyncio.create_task(self.run(visit))
        except BaseException:
            self.revoke(token)
            raise
        return {'token': token, 'expiresIn': LIFETIME}

    async def run(self, visit):
        active_guest.set(visit)
        await visit.worker.run()

    @asynccontextmanager
    async def access(self, scope, token):
        visit = self.visits.get(token)
        now = monotonic()
        if not visit or visit.expires <= now:
            self.revoke(token)
            raise VertixError(EXPIRED, 401)
        path = scope['path'].removeprefix(API)
        export = '/export/' in path
        if export and self.exporting:
            raise VertixError('An export is running. Retry shortly.', 429)
        visit.admit(scope['method'], path, now)
        visit.active += 1
        visit.idle.clear()
        if export:
            self.exporting = True
        scope['vertix.guest'] = visit
        key = active_guest.set(visit)
        try:
            yield
        finally:
            active_guest.reset(key)
            if export:
                self.exporting = False
            visit.active -= 1
            if not visit.active:
                visit.idle.set()

    def revoke(self, token):
        visit = self.visits.pop(token, None)
        if visit:
            task = asyncio.create_task(self.dispose(visit))
            self.disposing.add(task)
            task.add_done_callback(self.disposing.discard)

    async def dispose(self, visit):
        if visit.task:
            visit.task.cancel()
            await asyncio.gather(visit.task, return_exceptions=True)
        await visit.idle.wait()
        try:
            await asyncio.to_thread(shutil.rmtree, visit.store.directory)
        except OSError:
            logging.getLogger('vertix').warning('A temporary directory needs cleanup on restart.')

    def sweep(self):
        now = monotonic()
        for token, visit in list(self.visits.items()):
            if visit.expires <= now:
                self.revoke(token)

    async def cleanup(self):
        while True:
            await asyncio.sleep(15)
            self.sweep()

    @asynccontextmanager
    async def lifespan(self):
        self.directory.mkdir(parents=True, mode=0o700, exist_ok=True)
        cleaner = asyncio.create_task(self.cleanup())
        try:
            yield
        finally:
            cleaner.cancel()
            await asyncio.gather(cleaner, return_exceptions=True)
            for token in list(self.visits):
                self.revoke(token)
            await asyncio.gather(*self.disposing)
