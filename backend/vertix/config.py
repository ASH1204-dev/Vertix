import base64
import json
import os
import shutil
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import AliasChoices, Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[1]
API = '/api/v1'
ORIGINS = tuple(f'http://{host}:{port}' for host in ('127.0.0.1', 'localhost') for port in (5173, 8000))


def data_directory() -> Path:
    home = Path(os.environ['LOCALAPPDATA']) if 'LOCALAPPDATA' in os.environ else Path.home() / '.local' / 'share'
    return home / 'Vertix' / 'backend'


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix='VERTIX_', env_file=ROOT / '.env', extra='ignore', hide_input_in_errors=True)

    data_dir: Path = Field(default_factory=data_directory)
    max_upload_bytes: int = Field(default=10 * 1024 * 1024, ge=1024, le=25 * 1024 * 1024)
    max_pages: int = Field(default=25, ge=1, le=50)
    max_image_pixels: int = Field(default=16_000_000, ge=1_000_000, le=24_000_000)
    max_text_chars: int = Field(default=27_000, ge=1000, le=48_000)
    max_chunks: int = Field(default=20, ge=1, le=30)
    max_queued: int = Field(default=6, ge=1, le=32)
    parser_timeout: int = Field(default=180, ge=5, le=600)
    job_timeout: int = Field(default=300, ge=10, le=900)
    tesseract_path: str | None = None
    ocr_language: str = Field(default='eng', pattern=r'^[A-Za-z0-9_]+(?:\+[A-Za-z0-9_]+)*$')
    ocr_timeout: int = Field(default=20, ge=1, le=60)
    ollama_url: str = 'http://127.0.0.1:11434'
    model: str = Field(default='qwen2.5:1.5b', min_length=1, max_length=100)
    context_tokens: int = Field(default=2048, ge=1536, le=4096)
    generation_tokens: int = Field(default=640, ge=256, le=1024)
    temperature: float = Field(default=0, ge=0, le=0.5)
    model_timeout: float = Field(default=75, ge=0.05, le=300)
    model_retries: int = Field(default=1, ge=0, le=2)
    supabase_url: str | None = None
    supabase_publishable_key: SecretStr | None = None
    mode: Literal['local', 'online'] = 'local'
    ai_provider: Literal['ollama', 'groq'] = Field('ollama', validation_alias=AliasChoices('AI_PROVIDER', 'ai_provider'))
    youtube_api_key: SecretStr | None = Field(None, validation_alias='YOUTUBE_API_KEY')
    groq_api_key: SecretStr | None = Field(None, validation_alias=AliasChoices('GROQ_API_KEY', 'groq_api_key'))
    groq_model: str = Field('openai/gpt-oss-20b', validation_alias=AliasChoices('GROQ_MODEL', 'groq_model'),
                           pattern=r'^[a-zA-Z0-9._/-]{1,100}$')
    groq_completion_tokens: int = Field(default=1500, ge=512, le=2048)
    online_processing_enabled: bool = False
    guest_enabled: bool = False
    preview_mode: bool = False
    frontend_origin: str | None = None
    public_host: str | None = None
    hosted_database_url: SecretStr | None = None
    supabase_storage_secret: SecretStr | None = None
    daily_submissions: int = Field(default=3, ge=1, le=20)
    daily_inference_requests: int = Field(default=80, ge=1, le=100)
    daily_inference_tokens: int = Field(default=150_000, ge=8000, le=200_000)
    minute_inference_requests: int = Field(default=8, ge=1, le=10)
    minute_inference_tokens: int = Field(default=8000, ge=4500, le=8000)

    @model_validator(mode='after')
    def verify_endpoints(self):
        local = urlsplit(self.ollama_url)
        if local.scheme != 'http' or local.hostname not in {'127.0.0.1', '::1'} or not origin_only(local):
            raise ValueError('Ollama URL must use a loopback IP and an HTTP origin.')
        if self.generation_tokens > self.context_tokens - 1100:
            raise ValueError('Reserve at least 1100 model tokens for extraction input and instructions.')
        if bool(self.supabase_url) != bool(self.supabase_publishable_key):
            raise ValueError('Set both Supabase URL and publishable key to enable cloud sync.')
        if self.supabase_url:
            cloud = urlsplit(self.supabase_url)
            labels = (cloud.hostname or '').split('.')
            if cloud.scheme != 'https' or len(labels) != 3 or labels[1:] != ['supabase', 'co'] or cloud.port or not origin_only(cloud):
                raise ValueError('Supabase URL must use the project HTTPS origin on supabase.co.')
            key = self.supabase_publishable_key.get_secret_value()
            if not key.startswith('sb_publishable_') and not legacy_anon(key):
                raise ValueError('Supabase requires a publishable or legacy anon key.')
        if self.mode == 'local' and self.ai_provider != 'ollama':
            raise ValueError('Local mode requires AI_PROVIDER=ollama.')
        if self.mode == 'online':
            if self.ai_provider != 'groq':
                raise ValueError('Online mode requires AI_PROVIDER=groq.')
            if not all((self.supabase_url, self.hosted_database_url, self.supabase_storage_secret,
                        self.frontend_origin, self.public_host)):
                raise ValueError('Online mode requires Supabase Auth, a database URL, a Storage secret, and both public origins.')
            browser = urlsplit(self.frontend_origin)
            if (browser.scheme != 'https' or not public_name(browser.hostname) or browser.port
                    or browser.path or not origin_only(browser) or self.frontend_origin != f'https://{browser.hostname}'):
                raise ValueError('The online frontend must use one exact public HTTPS origin.')
            if not public_name(self.public_host):
                raise ValueError('Set the online API hostname without a scheme or port.')
            if not self.supabase_storage_secret.get_secret_value().startswith('sb_secret_'):
                raise ValueError('The hosted Storage credential must be a Supabase secret key.')
            # Lower ceilings for the initial Render instance. Lower environment overrides still work.
            self.max_upload_bytes = min(self.max_upload_bytes, 3 * 1024 * 1024)
            self.max_image_pixels = min(self.max_image_pixels, 8_000_000)
            self.max_pages = min(self.max_pages, 12)
            self.max_text_chars = min(self.max_text_chars, 12_000)
            self.max_chunks = min(self.max_chunks, 10)
        return self

    @property
    def inference_model(self):
        return self.groq_model if self.mode == 'online' else self.model

    def tesseract(self) -> str | None:
        if self.tesseract_path:
            return self.tesseract_path if Path(self.tesseract_path).is_file() else None
        for candidate in (shutil.which('tesseract'), Path(os.environ.get('ProgramFiles', 'C:/Program Files')) / 'Tesseract-OCR/tesseract.exe'):
            if candidate and Path(candidate).is_file():
                return str(candidate)
        return None


def origin_only(url) -> bool:
    return url.path in ('', '/') and not any((url.username, url.password, url.query, url.fragment))


def public_name(host: str | None) -> bool:
    if not host:
        return False
    parts = host.split('.')
    return len(parts) >= 2 and parts[-1].isalpha() and all(
        part and part[0].isalnum() and part[-1].isalnum() and
        all(char.isascii() and (char.isalnum() or char == '-') for char in part) for part in parts
    ) and parts[-1] not in {'localhost', 'local', 'internal'}


def legacy_anon(key: str) -> bool:
    try:
        _, payload, _ = key.split('.')
        return json.loads(base64.urlsafe_b64decode(payload + '=' * (-len(payload) % 4))).get('role') == 'anon'
    except (ValueError, UnicodeError, AttributeError):
        return False
