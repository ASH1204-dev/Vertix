import io
import json
from uuid import uuid4

from fastapi.testclient import TestClient
from pypdf import PdfReader

from vertix.app import create_app
from vertix.config import Settings
from vertix.schemas import Fields, JobResult, Process
from vertix.store import Store
from vertix.transform_calculate import calculate
from vertix.transform_types import blank

API = '/api/v1'


def make_draft(client, kind='report', source_id=None):
    response = client.post(API + '/drafts', json={'target':kind, 'source_id':source_id})
    assert response.status_code == 201, response.text
    return response.json()


def change(draft, key, value):
    field = next(item for item in draft['fields'] if item['key'] == key)
    field.update(value=value, origin='manual', evidence=None)


def save(client, record, draft, nonce=None):
    return client.post(f"{API}/drafts/{record['id']}/save", json={
        'revision':record['revision'], 'mutation_id':nonce or str(uuid4()), 'draft':draft,
    })


def change_report(draft, title='Local ledger'):
    change(draft, 'title', title)
    change(draft, 'findings', 'A durable local record.')
    column = {'key':'custom_warranty', 'label':'Warranty', 'type':'text'}
    draft['tables'][0]['columns'].insert(0,column)
    row = {'custom_warranty':{'value':'Two years','origin':'manual'},
           'metric':{'value':'Orders','origin':'manual'}}
    draft['tables'][0]['rows'].append(row)


def test_restores_after_app_restart_and_keeps_source_reference_and_values(tmp_path):
    settings = Settings(data_dir=tmp_path)
    with TestClient(create_app(settings), base_url='http://localhost', client=('127.0.0.1', 50000)) as first:
        source = first.post(API + '/documents/text', json={'text':'Persistence fixture', 'name':'Sample original'}).json()
        record = make_draft(first, source_id=source['id'])
        change_report(record['draft'])
        saved = save(first, record, record['draft']).raise_for_status().json()
        assert saved['revision'] == 2 and saved['status'] == 'ready'
    with TestClient(create_app(settings), base_url='http://localhost', client=('127.0.0.1', 50000)) as second:
        route = f"{API}/drafts/{saved['id']}"
        reopened = second.get(route).raise_for_status().json()
        assert reopened == saved
        assert reopened['source_id'] == source['id'] and reopened['source_name'] == 'Sample original'
        assert reopened['draft']['tables'][0]['columns'][0]['key'] == 'custom_warranty'
        assert reopened['draft']['tables'][0]['rows'][0]['custom_warranty']['value'] == 'Two years'
        assert reopened['draft']['fields'][1]['value'] is None
        assert second.delete(f"{API}/documents/{source['id']}").status_code == 204
        detached = second.get(route).raise_for_status().json()
        assert detached['source_id'] is None and detached['source_name'] == 'Sample original'
        assert detached['draft'] == reopened['draft']


def test_stale_write_rejected_and_replaying_lost_ack_is_idempotent(tmp_path):
    with TestClient(create_app(Settings(data_dir=tmp_path)), base_url='http://localhost', client=('127.0.0.1', 50000)) as client:
        original = make_draft(client)
        change_report(original['draft'])
        nonce = str(uuid4())
        stored = save(client, original, original['draft'], nonce).raise_for_status().json()
        assert save(client, original, original['draft'], nonce).json() == stored
        change(original['draft'],'title','Stale writer')
        assert save(client, original, original['draft']).status_code == 409
        route = f"{API}/drafts/{original['id']}"
        assert client.delete(route, params={'revision':1}).status_code == 409
        assert client.get(route).json()['draft']['fields'][0]['value'] == 'Local ledger'


def test_history_queries_duplicate_rename_and_lifecycle(tmp_path):
    with TestClient(create_app(Settings(data_dir=tmp_path)), base_url='http://localhost', client=('127.0.0.1', 50000)) as client:
        first = make_draft(client)
        assert first['status'] == 'incomplete'
        change_report(first['draft'])
        first = save(client,first,first['draft']).raise_for_status().json()
        assert make_draft(client, 'statement')['target'] == 'statement'
        route = f"{API}/drafts/{first['id']}"
        renamed = client.post(route + '/rename', json={'revision':2,'name':'Résumé extra'}).raise_for_status().json()
        assert client.get(API + '/drafts', params={'query':'RÉSUMÉ','target':'report'}).json()['items'] == [renamed]
        by_created = client.get(API + '/drafts', params={'sort':'created','limit':1}).json()
        assert by_created['items'][0]['target'] == 'statement' and by_created['next_offset'] == 1
        assert client.get(API + '/drafts', params={'sort':'modified','limit':1}).json()['items'][0]['id'] == first['id']
        failed = client.post(route + '/export/png?page=100', json={'revision':3})
        assert failed.status_code == 422
        assert client.get(route).json()['status'] == 'ready'
        exported = client.post(route + '/export/pdf', json={'revision':3}).raise_for_status()
        assert 'Local ledger' in PdfReader(io.BytesIO(exported.content)).pages[0].extract_text()
        reopened = client.get(route).json()
        assert reopened['status'] == 'exported' and reopened['exported_at']
        copy = client.post(route + '/duplicate', json={'revision':3}).raise_for_status().json()
        assert copy['name'] == 'Résumé extra (copy)' and copy['status'] == 'ready' and copy['id'] != first['id']
        change(reopened['draft'], 'title', 'Edited after export')
        assert save(client, reopened, reopened['draft']).json()['status'] == 'ready'
        assert client.post(route + '/export/pdf', json={'revision':3}).status_code == 409
        assert client.delete(route, params={'revision':4}).status_code == 204
        assert client.get(route).status_code == 404
        assert client.get(f"{API}/drafts/{copy['id']}").json()['draft']['fields'][0]['value'] == 'Local ledger'


def test_additive_backfill_keeps_old_jobs_and_does_not_resurrect_deleted_drafts(tmp_path):
    store = Store(tmp_path)
    store.initialize()
    source = store.ingest('Legacy note', 'text/plain', b'Old source')
    job = store.enqueue(str(source.id), Process(transformTo='report'), 3)
    prior = blank('report')
    prior.fields[0].value, prior.fields[0].origin = 'Legacy report', 'manual'
    snapshot = calculate(prior)
    payload = JobResult(documentId=source.id, fields=Fields(), draft=snapshot).model_dump_json()
    with store.connect() as db:
        db.execute('drop table transformation_drafts')
        db.execute("delete from workspace_schema_migrations where name='transformation_drafts_v1'")
        db.execute("update jobs set result=?, status='completed' where id=?", (payload, str(job)))
    store.initialize()
    draft = store.drafts.list('', None, 'created', 20, 0).items[0]
    assert draft.name == 'Legacy report'
    assert store.drafts.get(draft.id).original == snapshot
    assert store.job(str(job)).result.draftId == draft.id
    with store.connect() as db:
        assert json.loads(db.execute('select result from jobs where id=?', (str(job),)).fetchone()['result']) == json.loads(payload)
    store.drafts.remove(draft.id, draft.revision)
    store.initialize()
    assert store.drafts.list('', None, 'created', 20, 0).items == []
    assert store.job(str(job)).result.draft == snapshot
    assert store.path(str(source.id)).read_bytes() == b'Old source'
