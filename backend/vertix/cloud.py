from pathlib import Path
from uuid import NAMESPACE_URL, UUID, uuid5

import httpx

from .errors import VertixError
from .schemas import CloudDocument, Document

BUCKET = '/storage/v1/object/vertix-documents'
DOCUMENTS = '/rest/v1/documents'


class Cloud:
    def __init__(self, client: httpx.AsyncClient, key: str):
        self.client = client
        self.key = key

    async def user(self, token: str) -> tuple[UUID, dict[str, str]]:
        headers = {'apikey': self.key, 'Authorization': f'Bearer {token}'}
        response = await self.send('GET', '/auth/v1/user', headers)
        if response.status_code in (400, 401, 403):
            raise VertixError('Sign in to Supabase to continue.', 401)
        self.check(response)
        try:
            user = response.json()
            if user.get('is_anonymous') is not False or not user.get('email_confirmed_at') or user.get('role') != 'authenticated':
                raise VertixError('The online workspace and cloud copies require a verified email account.', 403)
            return UUID(user['id']), headers
        except (ValueError, TypeError, KeyError, AttributeError):
            raise VertixError('Supabase did not return a valid user identity.', 502) from None

    async def send(self, method, path, headers, **kwargs):
        try:
            return await self.client.request(method, path, headers=headers, **kwargs)
        except httpx.TimeoutException:
            raise VertixError('Supabase timed out. The cloud step can be retried with the same document.', 504) from None
        except httpx.HTTPError:
            raise VertixError('Supabase could not be reached. Local records are still available.', 503) from None

    @staticmethod
    def check(response):
        if response.status_code in (401, 403):
            raise VertixError('Supabase did not authorize this operation.', response.status_code)
        if not response.is_success:
            raise VertixError('Supabase did not complete this step. Verify the cloud setup or retry the operation.', 502)

    @staticmethod
    def cloud_id(owner, local_id):
        return uuid5(NAMESPACE_URL, f'vertix.cloud.document/{owner}/{local_id}')

    async def fetch_record(self, headers, params):
        response = await self.send('GET', DOCUMENTS, headers, params=params)
        self.check(response)
        try:
            return next(iter(response.json()), None)
        except (ValueError, TypeError):
            raise VertixError('Supabase returned an invalid document record.', 502) from None

    async def sync(self, document: Document, content: Path, token: str) -> CloudDocument:
        owner, headers = await self.user(token)
        if document.mimeType == 'text/plain':
            raise VertixError('Pasted text stays local with the current cloud storage schema.', 415)
        if document.bytes > 10_485_760:
            raise VertixError('The private cloud bucket accepts up to 10 MiB.', 413)
        cloud_id = self.cloud_id(owner, document.id)
        path = f'{owner}/{cloud_id}/source'
        params = {'id': f'eq.{cloud_id}', 'owner_id': f'eq.{owner}'}
        record = await self.fetch_record(headers, params)
        if not record:
            created = await self.send('POST', DOCUMENTS, headers, json={
                'id': str(cloud_id), 'name': document.name, 'mime_type': document.mimeType, 'size_bytes': document.bytes,
            })
            if created.status_code != 409:
                self.check(created)
            record = await self.fetch_record(headers, params)
        if not record or record.get('storage_path') != path:
            raise VertixError('The cloud reservation could not be verified.', 502)
        if record.get('storage_state') == 'deleting':
            raise VertixError('Finish removing the existing cloud copy before syncing again.', 409)
        if record.get('storage_state') != 'available':
            uploaded = await self.send('POST', f'{BUCKET}/{path}', headers | {'Content-Type': document.mimeType, 'x-upsert': 'false'}, content=content.read_bytes())
            if not uploaded.is_success and uploaded.status_code not in (400, 409):
                self.check(uploaded)
            # The hosted guard checks the stored object and refuses mismatches, including failed uploads.
            finalized = await self.send('PATCH', DOCUMENTS, headers | {'Prefer': 'return=representation'},
                                        params=params | {'storage_state': 'eq.pending_upload'}, json={'storage_state': 'available'})
            self.check(finalized)
            record = await self.fetch_record(headers, params)
            if not record or record.get('storage_state') != 'available':
                raise VertixError('The upload has not been finalized. Retry sync or remove its reservation.', 409)
        for review in document.reviews:
            review_id = uuid5(NAMESPACE_URL, f'vertix.cloud.review/{owner}/{review.id}')
            uploaded = await self.send('POST', '/rest/v1/review_history', headers | {'Prefer': 'resolution=ignore-duplicates'},
                                       json={'id': str(review_id), 'document_id': str(cloud_id), 'decision': review.decision.lower(),
                                             'notes': review.notes, 'fields': review.fields.model_dump()})
            self.check(uploaded)
        return CloudDocument(id=cloud_id, storagePath=path)

    async def remove(self, local_id, token):
        owner, headers = await self.user(token)
        cloud_id = self.cloud_id(owner, local_id)
        params = {'id': f'eq.{cloud_id}', 'owner_id': f'eq.{owner}'}
        path = f'{owner}/{cloud_id}/source'
        record = await self.fetch_record(headers, params)
        if record:
            if record.get('storage_path') != path:
                raise VertixError('The cloud reservation could not be verified.', 502)
            self.check(await self.send('PATCH', DOCUMENTS, headers, params=params, json={'storage_state': 'deleting'}))
        self.check(await self.send('DELETE', BUCKET, headers, json={'prefixes': [path]}))
        if record:
            self.check(await self.send('DELETE', DOCUMENTS, headers, params=params | {'storage_state': 'eq.deleting'}))
