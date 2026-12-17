"""Mocked external providers with a disposable PostgreSQL workspace."""

import asyncio
import json
import os
from time import monotonic, sleep
from urllib.parse import urlsplit
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient

from vertix.app import create_app
from vertix.config import Settings
from vertix.errors import VertixError
from vertix.groq import GROQ_ORIGIN, Groq, strict_schema
from vertix.jobs import CONSENT_VERSION
from vertix.schemas import Answer
from .fixtures import RECEIPT, raster

API = '/api/v1'
FRONTEND = 'https://vertix-preview.example'
CONSENT = {'X-Vertix-AI-Consent': CONSENT_VERSION, 'Origin': FRONTEND}
DOC = 'INVOICE\nSeller: Alder Paper\nCustomer: Lake Studio\nInvoice Number: TEST-71\nCurrency: EUR\nDate: 2026-12-16\nItem x2 @ 10.00\nTax: 0\nDiscount: 0'


def online_settings(tmp_path, **options):
    defaults = dict(data_dir=tmp_path, mode='online', ai_provider='groq',
                    supabase_url='https://vertixtest.supabase.co', supabase_publishable_key='sb_publishable_fixture',
                    supabase_storage_secret='sb_secret_fixture', public_host='vertix-api.example', frontend_origin=FRONTEND,
                    hosted_database_url='postgresql://vertix_hosted_runtime@127.0.0.1/vertix_online_test',
                    groq_api_key='synthetic-placeholder', online_processing_enabled=True)
    return Settings(_env_file=None, **(defaults | options))


def test_provider_switch_requires_online_security_configuration(tmp_path):
    assert Settings(_env_file=None, data_dir=tmp_path).inference_model == 'qwen2.5:1.5b'
    with pytest.raises(ValueError, match='Local mode requires'):
        Settings(_env_file=None, ai_provider='groq')
    with pytest.raises(ValueError, match='Online mode requires AI_PROVIDER=groq'):
        online_settings(tmp_path, ai_provider='ollama')
    with pytest.raises(ValueError, match='Online mode requires Supabase'):
        online_settings(tmp_path, hosted_database_url=None)
    with pytest.raises(ValueError, match='exact public HTTPS origin'):
        online_settings(tmp_path, frontend_origin='http://localhost:5173')


def test_groq_checks_missing_key_and_activation_before_network(tmp_path):
    async def scenario():
        calls = []
        async def reserve(tokens):
            calls.append(tokens)
        async with httpx.AsyncClient(base_url=GROQ_ORIGIN, transport=httpx.MockTransport(
                lambda _: pytest.fail('No request is permitted before activation.'))) as client:
            for options, reason in [({'groq_api_key': None}, 'GROQ_API_KEY'),
                                    ({'online_processing_enabled': False}, 'currently disabled')]:
                config = online_settings(tmp_path, **options)
                provider = Groq(config, client, reserve)
                assert not (await provider.status()).available
                with pytest.raises(VertixError, match=reason) as blocked:
                    await provider.structured(config.groq_model, Answer, 'System rules', 'Synthetic input')
                assert blocked.value.status == 503
        assert not calls
    asyncio.run(scenario())


def test_groq_strict_schema_and_rate_limit_recovery(tmp_path):
    async def scenario():
        attempts = []
        reserved = []
        config = online_settings(tmp_path)
        async def reserve(tokens):
            reserved.append(tokens)
        def upstream(request):
            assert str(request.url) == GROQ_ORIGIN + 'chat/completions'
            body = json.loads(request.content)
            assert body['model'] == config.groq_model and body['stream'] is False
            schema = body['response_format']['json_schema']
            assert schema['strict'] and schema['schema']['required'] == ['answer']
            assert schema['schema']['additionalProperties'] is False
            assert 'tools' not in body
            attempts.append(body)
            if len(attempts) == 1:
                return httpx.Response(429, headers={'Retry-After': '0'})
            if len(attempts) == 3:
                return httpx.Response(429, headers={'Retry-After': '60'}, json={'error': 'private diagnostic'})
            return httpx.Response(200, json={'choices': [{'finish_reason': 'stop', 'message': {'content': '{"answer":"ready"}'}}]})
        async with httpx.AsyncClient(base_url=GROQ_ORIGIN, transport=httpx.MockTransport(upstream)) as client:
            provider = Groq(config, client, reserve)
            result, _ = await provider.structured(config.groq_model, Answer, 'Application rules', 'Synthetic source')
            assert result.answer == 'ready' and len(reserved) == 2
            with pytest.raises(VertixError, match='Groq rate limit reached') as blocked:
                await provider.structured(config.groq_model, Answer, 'Application rules', 'Synthetic source')
            assert blocked.value.status == 429 and len(reserved) == 3
        assert strict_schema({'type': 'object', 'properties': {'title': {'type': 'string'}}})['required'] == ['title']
    asyncio.run(scenario())


@pytest.fixture
def hosted(tmp_path):
    dsn = os.environ.get('VERTIX_TEST_HOSTED_DSN')
    if not dsn:
        pytest.skip('Set VERTIX_TEST_HOSTED_DSN to a disposable PostgreSQL with the hosted migration.')
    parsed = urlsplit(dsn)
    assert parsed.hostname == '127.0.0.1' and parsed.path == '/vertix_online_test'
    config = online_settings(tmp_path, hosted_database_url=dsn, daily_submissions=12)
    owners = {'owner-one': str(uuid4()), 'owner-two': str(uuid4())}
    objects, inferences = {}, []

    def auth(request):
        token = request.headers.get('authorization', '').removeprefix('Bearer ')
        if token not in owners:
            return httpx.Response(401)
        return httpx.Response(200, json={'id': owners[token], 'role': 'authenticated',
                                         'is_anonymous': False, 'email_confirmed_at': '2026-12-16T00:00:00Z'})

    def storage(request):
        assert request.headers.get('apikey') == 'sb_secret_fixture'
        prefix = '/storage/v1/object/'
        path = request.url.path.removeprefix(prefix)
        bucket = 'vertix-online-sources'
        if request.method == 'POST':
            key = path.removeprefix(bucket + '/')
            assert key not in objects
            objects[key] = request.content
            return httpx.Response(200, json={})
        if request.method == 'GET':
            key = path.removeprefix(f'authenticated/{bucket}/')
            return httpx.Response(200, content=objects[key]) if key in objects else httpx.Response(404)
        if request.method == 'DELETE':
            for key in json.loads(request.content)['prefixes']:
                objects.pop(key, None)
            return httpx.Response(200, json=[])
        pytest.fail('Unexpected Storage route')

    def groq(request):
        assert request.headers.get('authorization') == 'Bearer synthetic-placeholder'
        if request.method == 'GET':
            return httpx.Response(200, json={'data': [{'id': config.groq_model}]})
        payload = json.loads(request.content)
        inferences.append(payload)
        properties = payload['response_format']['json_schema']['schema']['properties']
        result = {key: ([] if definition.get('type') == 'array' else None) for key, definition in properties.items()}
        return httpx.Response(200, json={'choices': [{'finish_reason': 'stop', 'message': {'content': json.dumps(result)}}]})

    def client(**overrides):
        # Functional tests exercise mode behavior without waiting for real quota windows.
        configured = config.model_copy(update={'minute_inference_tokens': 100_000, **overrides})
        app = create_app(configured, cloud_transport=httpx.MockTransport(auth), groq_transport=httpx.MockTransport(groq),
                         storage_transport=httpx.MockTransport(storage), hosted_connection_options={'sslmode': 'disable'})
        return TestClient(app, base_url='https://vertix-api.example')

    return client, objects, inferences, owners


def wait_for_job(client, job_id, identity):
    deadline = monotonic() + 15
    while monotonic() < deadline:
        result = client.get(API + '/jobs/' + job_id, headers=identity).raise_for_status().json()
        if result['status'] not in {'running', 'queued'}:
            return result
        sleep(.1)
    pytest.fail('Hosted job did not complete.')


def test_hosted_owner_access_revision_conflicts_and_restart(hosted):
    client, objects, _, owners = hosted
    one = {'Authorization': 'Bearer owner-one'}
    two = {'Authorization': 'Bearer owner-two'}
    with client() as api:
        assert api.get(API + '/health').status_code == 200
        assert api.get(API + '/documents').status_code == 401
        assert api.get(API + '/drafts', headers={'Authorization': 'Bearer invalid'}).status_code == 401
        assert api.get(API + '/drafts', headers=one | {'Origin': 'https://other.example'}).status_code == 403
        assert api.options(API + '/documents', headers={
            'Origin': FRONTEND, 'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'authorization,x-vertix-ai-consent'}).headers['access-control-allow-origin'] == FRONTEND
        source = api.post(API + '/documents/text', headers=one, json={'text': DOC}).raise_for_status().json()['id']
        other = api.post(API + '/documents/text', headers=two, json={'text': DOC}).raise_for_status().json()['id']
        assert source != other and set(objects) == {f'{owners["owner-one"]}/{source}/source', f'{owners["owner-two"]}/{other}/source'}
        assert api.get(API + f'/documents/{source}/source', headers=one).text == DOC
        assert api.get(API + f'/documents/{source}/source', headers=two).status_code == 404
        assert api.delete(API + f'/documents/{source}', headers=two).status_code == 404
        assert api.post(API + f'/documents/{source}/transform/invoice', headers=one).status_code == 403
        started = api.post(API + f'/documents/{source}/transform/invoice', headers=one | CONSENT).raise_for_status().json()['jobId']
        assert api.get(API + f'/jobs/{started}', headers=two).status_code == 404
        draft_id = wait_for_job(api, started, one)['result']['draftId']
        target = API + '/drafts/' + draft_id
        assert api.get(target, headers=two).status_code == 404
        draft = api.get(target, headers=one).json()
        assert draft['draft']['target'] == 'invoice'
        assert api.post(target + '/rename', headers=one, json={'revision': 1, 'name': 'Revised online invoice'}).status_code == 200
        assert api.post(target + '/rename', headers=one, json={'revision': 1, 'name': 'An older edit'}).status_code == 409
    with client() as api:
        draft = api.get(target, headers=one).raise_for_status().json()
        assert draft['name'] == 'Revised online invoice' and draft['revision'] == 2
        assert api.get(API + '/drafts?query=ONLINE', headers=one).json()['items'][0]['id'] == draft_id
        assert api.delete(API + f'/documents/{source}', headers=one).status_code == 204
        assert f'{owners["owner-one"]}/{source}/source' not in objects
        assert api.get(target, headers=one).json()['source_id'] is None


def test_hosted_all_transformations_exports_and_duplicate_submission(hosted):
    client, _, inferences, _ = hosted
    user = {'Authorization': 'Bearer owner-one'} | CONSENT
    with client() as api:
        for mode in ('invoice', 'receipt', 'contract', 'statement', 'report'):
            source = api.post(API + '/documents/text', headers=user, json={'text': DOC + '\nSynthetic ' + mode}).raise_for_status().json()['id']
            endpoint = API + f'/documents/{source}/transform/{mode}'
            job = api.post(endpoint, headers=user).raise_for_status().json()['jobId']
            result = wait_for_job(api, job, user)
            assert result['status'] == 'completed', result.get('error')
            assert api.post(endpoint, headers=user).json()['jobId'] == job
            draft = api.get(API + '/drafts/' + result['result']['draftId'], headers=user).raise_for_status().json()
            assert draft['target'] == mode
            assert draft['original']['target'] == mode
        assert len(inferences) == 5
        for kind, pattern in (('pdf', b'%PDF'), ('docx', b'PK'), ('png', b'\x89PNG'), ('jpeg', b'\xff\xd8'),
                              ('csv', b'\xef\xbb\xbfDocument'), ('json', b'{'), ('txt', b'Report')):
            result = api.post(API + f'/drafts/{draft["id"]}/export/{kind}', headers=user,
                              json={'revision': draft['revision']}).raise_for_status()
            assert result.content.startswith(pattern), (kind, result.content[:32])


def test_sensitive_data_is_blocked_before_inference(hosted):
    client, _, inferences, _ = hosted
    user = {'Authorization': 'Bearer owner-one'} | CONSENT
    with client() as api:
        doc = api.post(API + '/documents/text', headers=user, json={'text': 'Draft note\nContact: sample@example.invalid'}).raise_for_status().json()['id']
        job = api.post(API + f'/documents/{doc}/process', headers=user).raise_for_status().json()['jobId']
        result = wait_for_job(api, job, user)
        assert result['status'] == 'failed' and 'sensitive information' in result['error']
        assert not inferences


def test_online_quota_is_durable_and_ignores_duplicate_files(hosted):
    client, _, _, _ = hosted
    user = {'Authorization': 'Bearer owner-one'} | CONSENT
    with client(daily_submissions=1) as api:
        new = api.post(API + '/documents/text', headers=user, json={'text': DOC}).raise_for_status()
        duplicate = api.post(API + '/documents/text', headers=user, json={'text': DOC})
        assert duplicate.status_code == 200 and duplicate.json()['id'] == new.json()['id']
        assert api.post(API + '/documents/text', headers=user, json={'text': 'Unrelated sample'}).status_code == 429
        assert api.delete(API + '/documents/' + new.json()['id'], headers=user).status_code == 204
    with client(daily_submissions=1) as api:
        assert api.post(API + '/documents/text', headers=user, json={'text': DOC}).status_code == 429


def test_online_ocr_and_saved_review(hosted):
    if not Settings(_env_file=None).tesseract():
        pytest.skip('Tesseract is required to test hosted OCR.')
    client, _, inferences, _ = hosted
    user = {'Authorization': 'Bearer owner-one'} | CONSENT
    with client() as api:
        image = raster(RECEIPT)
        doc = api.post(API + '/documents', headers=user,
                       files={'document': ('receipt.png', image, 'image/png')}).raise_for_status().json()['id']
        assert api.get(API + f'/documents/{doc}/source', headers=user).content == image
        job = api.post(API + f'/documents/{doc}/process', headers=user).raise_for_status().json()['jobId']
        result = wait_for_job(api, job, user)
        assert result['status'] == 'completed', result.get('error')
        report = api.get(API + f'/documents/{doc}/report', headers=user).raise_for_status().json()
        assert report['pages'][0]['source'] == 'ocr' and report['data']['total'] == '25.20'
        assert inferences
        assert api.post(API + f'/documents/{doc}/reviews', headers=user,
                        json={'decision': 'Accepted', 'notes': 'Synthetic review', 'fields': report['fields']}).status_code == 204
        assert api.get(API + f'/documents/{doc}', headers=user).json()['reviews'][0]['decision'] == 'Accepted'
