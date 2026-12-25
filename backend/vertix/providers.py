import json
from typing import Protocol, TypeVar

import httpx
from pydantic import BaseModel

from .schemas import Models

Result = TypeVar('Result', bound=BaseModel)


class AIProvider(Protocol):
    async def status(self) -> Models: ...

    async def require_model(self, model: str) -> None: ...

    async def structured(self, model: str, schema: type[Result], system: str,
                         prompt: str, *, wait: bool = True) -> tuple[Result, int]: ...


async def bounded_json(client, method, path, *, limit=1_048_576, **kwargs):
    body = bytearray()
    headers = {**kwargs.pop('headers', {}), 'Accept-Encoding': 'identity'}
    async with client.stream(method, path, headers=headers, **kwargs) as response:
        response.raise_for_status()
        if response.headers.get('content-encoding', 'identity').lower() != 'identity':
            raise ValueError('Unexpected provider response encoding.')
        async for chunk in response.aiter_bytes(chunk_size=65_536):
            if len(body) + len(chunk) > limit:
                raise ValueError('Provider response exceeded its size limit.')
            body.extend(chunk)
    return json.loads(body)
