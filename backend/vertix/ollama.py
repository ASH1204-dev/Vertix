import asyncio
import json
from time import perf_counter
from typing import TypeVar

import httpx
from pydantic import BaseModel, ValidationError

from .config import Settings
from .errors import VertixError
from .schemas import Invoice, Models

Result = TypeVar('Result', bound=BaseModel)
MAX_OLLAMA_RESPONSE = 1_048_576


def generation_schema(node):
    if isinstance(node, list):
        return [generation_schema(value) for value in node]
    if not isinstance(node, dict):
        return node
    cleaned = {key: generation_schema(value) for key, value in node.items() if key not in {'title', 'default', 'description', 'examples'}}
    if cleaned.get('type') == 'object' and 'properties' in cleaned:
        cleaned['required'] = list(cleaned['properties'])
    return cleaned


class Ollama:
    def __init__(self, config: Settings, client: httpx.AsyncClient):
        self.config = config
        self.client = client
        self.slot = asyncio.Semaphore(1)

    async def status(self) -> Models:
        models = []
        try:
            async with asyncio.timeout(2):
                result = await self.read_json('GET', '/api/tags')
            models = sorted({entry['name'] for entry in result['models']
                             if isinstance(entry['name'], str) and not entry['name'].endswith(('-cloud', ':cloud'))
                             and entry.get('size', 0) > 0 and entry.get('details', {}).get('format') == 'gguf'
                             and not entry.get('remote_host') and not entry.get('remote_model')})
        except (TimeoutError, httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
            pass
        return Models(available=self.config.model in models, model=self.config.model, models=models)

    async def require_model(self, model: str):
        if model not in (await self.status()).models:
            raise VertixError('The requested local model is unavailable. Start Ollama and check the installed models.', 503)

    async def read_json(self, method, endpoint, **kwargs):
        body = bytearray()
        async with self.client.stream(method, endpoint, headers={'Accept-Encoding': 'identity'}, **kwargs) as response:
            response.raise_for_status()
            if response.headers.get('content-encoding', 'identity') != 'identity':
                raise ValueError('Unexpected encoding from Ollama.')
            async for chunk in response.aiter_bytes(chunk_size=65_536):
                if len(body) + len(chunk) > MAX_OLLAMA_RESPONSE:
                    raise ValueError('Ollama response exceeded its size limit.')
                body.extend(chunk)
        return json.loads(body)

    async def structured(self, model: str, schema: type[Result], system: str, prompt: str, *, wait: bool = True) -> tuple[Result, int]:
        if not wait and self.slot.locked():
            raise VertixError('The local model is busy. Retry after the current inference finishes.', 429)
        original_schema = schema.model_json_schema()
        compact_schema = generation_schema(original_schema)
        payload = {
            'model': model, 'stream': False, 'format': original_schema if schema is Invoice else compact_schema, 'keep_alive': '90s',
            'options': {'num_ctx': getattr(schema, 'local_context', self.config.context_tokens), 'num_predict': self.config.generation_tokens,
                        'temperature': self.config.temperature, 'seed': 42},
            'messages': [{'role': 'system', 'content': system}, {'role': 'user', 'content': prompt}],
        }
        async with self.slot:
            start = perf_counter()
            for attempt in range(self.config.model_retries + 1):
                try:
                    async with asyncio.timeout(self.config.model_timeout):
                        result = await self.read_json('POST', '/api/chat', json=payload)
                    if result.get('done_reason') == 'length':
                        raise ValueError('Model output reached the token limit.')
                    parsed = schema.model_validate_json(result['message']['content'])
                    return parsed, round((perf_counter() - start) * 1000)
                except (TimeoutError, httpx.TimeoutException):
                    # The local runner may still be finishing the timed-out request.
                    raise VertixError('Ollama inference timed out. Retry with less text.', 504) from None
                except httpx.ConnectError:
                    raise VertixError('Ollama is unavailable. Start the local Ollama service and retry.', 503) from None
                except httpx.HTTPStatusError as error:
                    if error.response.status_code < 500:
                        raise VertixError('Ollama rejected the selected local model or generation settings.', 503) from None
                    failure = VertixError('Ollama failed during inference. Retry when the local runtime is ready.', 502)
                except httpx.HTTPError:
                    failure = VertixError('Ollama disconnected during inference.', 502)
                except (ValidationError, ValueError, KeyError, TypeError, AttributeError):
                    failure = VertixError('The model did not return valid structured data. Try a shorter document.', 502)
                    payload['format'] = compact_schema if payload['format'] is original_schema else original_schema
                    payload['messages'][0]['content'] += ' Keep the response short and return only the JSON object.'
                if attempt == self.config.model_retries:
                    raise failure from None
                await asyncio.sleep(0.2)
        raise RuntimeError('Unreachable model retry state.')
