import asyncio
import json
from time import monotonic, perf_counter

import httpx
from pydantic import ValidationError

from .errors import InferenceWindowFull, VertixError
from .providers import bounded_json
from .schemas import Models

GROQ_ORIGIN = 'https://api.groq.com/openai/v1/'


def strict_schema(node):
    if isinstance(node, dict):
        result = {key: strict_schema(value) for key, value in node.items()
                  if key not in {'title', 'description', 'default', 'examples'}}
        for key in ('properties', '$defs'):
            if key in node:
                result[key] = {name: strict_schema(value) for name, value in node[key].items()}
        if result.get('type') == 'object' and 'properties' in result:
            result['additionalProperties'] = False
            result['required'] = list(result['properties'])
        return result
    if isinstance(node, list):
        return [strict_schema(child) for child in node]
    return node


def short_retry_after(response):
    value = response.headers.get('retry-after', '')
    if value.isascii() and value.isdecimal() and len(value) <= 2 and int(value) <= 3:
        return max(.25, int(value))
    return None


class Groq:
    def __init__(self, settings, client, reserve):
        self.settings = settings
        self.client = client
        self.reserve = reserve
        self.slot = asyncio.Semaphore(1)
        self.status_lock = asyncio.Lock()
        self.checked_until = 0
        self.models = []

    async def require_model(self, model):
        if not self.settings.groq_api_key or not self.settings.groq_api_key.get_secret_value().strip():
            raise VertixError('Online AI is unavailable until the administrator configures GROQ_API_KEY.', 503)
        if not self.settings.online_processing_enabled:
            raise VertixError('Online AI processing is currently disabled.', 503)
        if model != self.settings.groq_model:
            raise VertixError('The requested online model is unavailable.', 422)

    async def status(self):
        model = self.settings.groq_model
        try:
            await self.require_model(model)
        except VertixError:
            return Models(available=False, model=model, models=[])
        async with self.status_lock:
            if monotonic() >= self.checked_until:
                try:
                    async with asyncio.timeout(3):
                        payload = await bounded_json(self.client, 'GET', 'models')
                    self.models = [model] if any(row.get('id') == model for row in payload['data']) else []
                except (httpx.HTTPError, TimeoutError, ValueError, TypeError, KeyError, AttributeError):
                    self.models = []
                self.checked_until = monotonic() + 30
        return Models(available=bool(self.models), model=model, models=self.models)

    async def structured(self, model, schema, system, prompt, *, wait=True):
        await self.require_model(model)
        if not wait and self.slot.locked():
            raise VertixError('Online inference is busy. Retry shortly.', 429)
        payload = {
            'model': model,
            'messages': [{'role': 'system', 'content': system}, {'role': 'user', 'content': prompt}],
            'stream': False,
            'reasoning_effort': 'low',
            'max_completion_tokens': self.settings.groq_completion_tokens,
            'response_format': {'type': 'json_schema', 'json_schema': {
                'name': schema.__name__, 'strict': True, 'schema': strict_schema(schema.model_json_schema()),
            }},
        }
        # Reserve each attempt before sending text. UTF-8 byte length is deliberately conservative.
        reserved = len(json.dumps(payload, ensure_ascii=False, separators=(',', ':')).encode()) + self.settings.groq_completion_tokens + 128
        start = perf_counter()
        async with self.slot:
            for attempt in range(2):
                try:
                    await self.reserve(reserved)
                except InferenceWindowFull as error:
                    await asyncio.sleep(error.seconds + .1)
                    await self.reserve(reserved)
                try:
                    async with asyncio.timeout(self.settings.model_timeout):
                        result = await bounded_json(self.client, 'POST', 'chat/completions', json=payload)
                    choice = result['choices'][0]
                    if choice.get('finish_reason') != 'stop' or choice['message'].get('refusal'):
                        raise ValueError('The model did not complete the requested output.')
                    content = schema.model_validate_json(choice['message']['content'])
                    return content, round((perf_counter() - start) * 1000)
                except httpx.HTTPStatusError as error:
                    code = error.response.status_code
                    if code == 429:
                        retry = short_retry_after(error.response)
                        if attempt == 0 and retry is not None:
                            await asyncio.sleep(retry)
                            continue
                        raise VertixError('Groq rate limit reached. Wait and retry processing later.', 429) from None
                    if code in {401, 403, 404}:
                        raise VertixError('The online model is unavailable. Check the Groq configuration.', 503) from None
                    raise VertixError('Groq could not complete this request. Try again later.', 502) from None
                except (TimeoutError, httpx.TimeoutException):
                    raise VertixError('Groq inference timed out. Retry with a shorter document.', 504) from None
                except httpx.HTTPError:
                    raise VertixError('Groq is temporarily unreachable.', 503) from None
                except (ValidationError, ValueError, KeyError, IndexError, TypeError, AttributeError):
                    raise VertixError('Groq did not return valid structured data. Review the source and try again.', 502) from None
        raise RuntimeError('Unreachable Groq retry state.')
