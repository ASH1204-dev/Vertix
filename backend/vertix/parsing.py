import asyncio
import json
import os
import re
import signal
import sys
import tempfile
import unicodedata
from collections.abc import Callable
from pathlib import Path

from .config import ROOT, Settings
from .errors import VertixError
from .schemas import Event, OCRStatus, Page


def detected_type(data: bytes, filename: str) -> str:
    if re.match(rb'%PDF-[12]\.\d', data[:16]):
        return 'application/pdf'
    if data.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'image/png'
    if data.startswith(b'\xff\xd8\xff'):
        return 'image/jpeg'
    if filename.lower().endswith('.txt'):
        try:
            content = data.decode('utf-8-sig')
        except UnicodeError:
            raise VertixError('Save the text file as UTF-8 and try again.', 415) from None
        if content.strip() and not any(unicodedata.category(char) == 'Cc' and char not in '\t\n\r' for char in content):
            return 'text/plain'
        raise VertixError('The text file is empty or contains binary data.', 415)
    raise VertixError('Choose a PDF, PNG, JPEG, or UTF-8 text file.', 415)


def file_type(data: bytes, filename: str = '', content_type: str | None = None) -> str:
    detected = detected_type(data, filename)
    declared = (content_type or '').partition(';')[0].strip().lower()
    declared = {'image/jpg': 'image/jpeg', 'application/x-pdf': 'application/pdf'}.get(declared, declared)
    if declared not in ('', 'application/octet-stream', detected):
        raise VertixError('The uploaded file type does not match its contents.', 415)
    return detected


def safe_name(name: str, default: str) -> str:
    leaf = re.split(r'[/\\]', name)[-1]
    clean = ''.join(ch for ch in unicodedata.normalize('NFC', leaf) if not unicodedata.category(ch).startswith('C'))
    clean = re.sub(r'[<>:"|?*]', '_', clean)[:220].strip(' .')
    return clean or default


class Parser:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.slot = asyncio.Semaphore(1)
        self.scratch = settings.data_dir / 'scratch'
        self.child_env = None
        if settings.mode == 'online':
            permitted = {'PATH', 'LANG', 'LC_ALL', 'TMPDIR', 'TEMP', 'TMP', 'SYSTEMROOT', 'WINDIR', 'TESSDATA_PREFIX'}
            self.child_env = {key: value for key, value in os.environ.items() if key.upper() in permitted}
            self.child_env.update({'VERTIX_PARSER_MAX_MEMORY': '335544320', 'OMP_THREAD_LIMIT': '1'})

    async def inspect(self, content: bytes, mime: str):
        if self.slot.locked():
            raise VertixError('The local parser is busy. Retry this upload in a moment.', 429)
        self.scratch.mkdir(mode=0o700, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix='intake-', dir=self.scratch) as directory:
            path = Path(directory) / 'source'
            path.write_bytes(content)
            await self.run('inspect', path, mime, lambda _: None)

    async def extract(self, path: Path, mime: str, on_progress: Callable[[Event], None]) -> list[Page]:
        return await self.run('extract', path, mime, on_progress)

    async def run(self, operation: str, path: Path, mime: str, on_progress: Callable[[Event], None],
                  *, page_cap: int = 50, text_cap: int = 48000) -> list[Page]:
        config = self.settings
        options = json.dumps({
            'max_pages': page_cap if operation == 'study' else min(config.max_pages, page_cap),
            'max_image_pixels': config.max_image_pixels,
            'max_text_chars': text_cap if operation == 'study' else min(config.max_text_chars, text_cap),
            'tesseract': config.tesseract(),
            'ocr_language': config.ocr_language, 'ocr_timeout': config.ocr_timeout,
        })
        async with self.slot:
            process = await asyncio.create_subprocess_exec(
                sys.executable, '-X', 'utf8', '-m', 'vertix.parser_worker', operation, str(path), mime, options,
                cwd=ROOT, env=self.child_env, start_new_session=config.mode == 'online' and os.name == 'posix',
                stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL, limit=2_000_000,
            )
            try:
                async with asyncio.timeout(min(15, config.parser_timeout) if operation == 'inspect' else config.parser_timeout):
                    while line := await process.stdout.readline():
                        message = json.loads(line)
                        if 'error' in message:
                            raise VertixError(message['error'])
                        if 'event' in message:
                            on_progress(Event.model_validate(message['event']))
                        if 'pages' in message:
                            pages = [Page.model_validate(page) for page in message['pages']]
                            if await process.wait() == 0:
                                return pages
                    await process.wait()
                    raise VertixError('The document parser stopped unexpectedly. Try a smaller or regenerated file.')
            except TimeoutError:
                raise VertixError('Document parsing exceeded its time limit. Try a smaller file.', 504) from None
            finally:
                if process.returncode is None:
                    try:
                        if config.mode == 'online' and os.name == 'posix':
                            os.killpg(process.pid, signal.SIGKILL)
                        else:
                            process.kill()
                    except ProcessLookupError:
                        pass
                    await process.wait()

    async def status(self) -> OCRStatus:
        executable = self.settings.tesseract()
        if not executable:
            return OCRStatus(available=False)

        async def command(flag: str) -> list[str]:
            child = await asyncio.create_subprocess_exec(executable, flag, env=self.child_env,
                                                         stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
            try:
                output, _ = await asyncio.wait_for(child.communicate(), 4)
            finally:
                if child.returncode is None:
                    child.kill()
                    await child.wait()
            return output.decode(errors='replace').splitlines() if child.returncode == 0 else []

        try:
            version, languages = await asyncio.gather(command('--version'), command('--list-langs'))
        except (OSError, TimeoutError):
            return OCRStatus(available=False)
        available = bool(version) and set(self.settings.ocr_language.split('+')).issubset(languages[1:])
        return OCRStatus(available=available, version=version[0] if version else None, languages=languages[1:])
