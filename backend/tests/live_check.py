"""Exercise the running local API against its OpenAPI document using synthetic inputs."""

import json
import os
from time import monotonic, sleep
from uuid import uuid4

import httpx

from .fixtures import GENERAL, INVOICE, RECEIPT, digital_pdf, raster

BASE = os.environ.get('VERTIX_LIVE_CHECK_URL', 'http://127.0.0.1:8000')
PREFIX = '/api/v1'


def verify():
    with httpx.Client(base_url=BASE, timeout=15, trust_env=False) as client:
        docs = client.get('/docs')
        assert docs.status_code == 200 and '/docs-assets/swagger-ui-bundle.js' in docs.text
        assert client.get('/docs-assets/swagger-ui-bundle.js').status_code == 200
        api = client.get('/openapi.json').raise_for_status().json()['paths']
        remaining = {(verb.upper(), path) for path, operations in api.items() for verb in operations}
        created = []
        saved_ids = []

        def invoke(method, template, status=200, *, ids=None, **request):
            path = PREFIX + template
            api[path][method.lower()]
            response = client.request(method, path.format(**(ids or {})), **request)
            assert response.status_code == status, (method, path, response.status_code, response.text[:500])
            remaining.discard((method, path))
            return response

        def upload(media, content, name):
            result = invoke('POST', '/documents', 201, files={'document': (name, content, media)}).json()
            created.append(result['id'])
            return result['id']

        def submit(text, name):
            result = invoke('POST', '/documents/text', 201, json={'text': text, 'name': name}).json()
            created.append(result['id'])
            return result['id']

        def start(document_id, **options):
            return invoke('POST', '/documents/{document_id}/process', 202, ids={'document_id': document_id}, json=options).json()['jobId']

        def finish(job_id, document_id):
            deadline = monotonic() + 240
            observed = set()
            while monotonic() < deadline:
                job = invoke('GET', '/jobs/{job_id}', ids={'job_id': job_id}).json()
                observed.add(job['event']['stage'])
                assert job['status'] != 'failed', job.get('error')
                if job['status'] == 'completed':
                    report = invoke('GET', '/documents/{document_id}/report', ids={'document_id': document_id}).json()
                    assert report['mode'] == 'live' and report['inferenceMs'] > 0
                    return report, sorted(observed)
                sleep(0.2)
            raise TimeoutError('The local benchmark job exceeded four minutes.')

        try:
            assert invoke('GET', '/health').json()['database'] == 'ready'
            assert invoke('GET', '/status').json()['model']
            assert invoke('GET', '/ollama/status').json()['available']
            assert invoke('GET', '/models').json()['model'] == 'qwen2.5:1.5b'
            assert invoke('GET', '/ocr/status').json()['available']
            assert invoke('GET', '/storage').json()['persistence'] == 'local-sqlite'
            assert invoke('GET', '/evaluation').json() == []

            invoice = upload('application/pdf', digital_pdf(), 'synthetic-invoice.pdf')
            inv_ids = {'document_id': invoice}
            assert invoke('GET', '/documents/{document_id}/source', ids=inv_ids).content == digital_pdf()
            duplicate = invoke('POST', '/documents', files={'document': ('duplicate.pdf', digital_pdf(), 'application/pdf')}).json()
            assert duplicate['duplicate'] and duplicate['id'] == invoice
            invoke('GET', '/documents/{document_id}/extraction', 204, ids=inv_ids)
            await_invoice = start(invoice)
            queued = submit('A disposable queued test document.', 'Cancellation check')
            queued_job = start(queued)
            assert invoke('POST', '/jobs/{job_id}/cancel', ids={'job_id': queued_job}).json()['status'] == 'cancelled'
            invoice_report, stages = finish(await_invoice, invoice)
            assert invoice_report['pages'][0]['source'] == 'pdf_text'
            assert invoice_report['kind'] == 'invoice'
            assert invoice_report['fields']['total'] == '103.00'

            scan = upload('application/pdf', raster(INVOICE, 'PDF'), 'synthetic-scan.pdf')
            scan_report, scan_stages = finish(start(scan), scan)
            assert scan_report['pages'][0]['source'] == 'ocr' and scan_report['fields']['total'] == '103.00'

            receipt = upload('image/png', raster(RECEIPT), 'synthetic-receipt.png')
            receipt_report, receipt_stages = finish(start(receipt), receipt)
            assert receipt_report['pages'][0]['source'] == 'ocr' and receipt_report['kind'] == 'receipt'
            assert receipt_report['fields']['total'] == '25.20'

            jpeg = upload('image/jpeg', raster(RECEIPT, 'JPEG'), 'synthetic-receipt.jpeg')
            jpeg_report, jpeg_stages = finish(start(jpeg), jpeg)
            assert jpeg_report['kind'] == 'receipt' and jpeg_report['pages'][0]['source'] == 'ocr'
            assert jpeg_report['fields']['total'] == '25.20'

            text = submit(GENERAL, 'Synthetic meeting notes')
            general, general_stages = finish(start(text, instruction='Identify the coordinator and the approved budget.'), text)
            assert general['kind'] == 'general' and general['pages'][0]['source'] == 'pasted'
            assert any(issue['field'] == 'document' for issue in general['issues'])

            fields = invoke('GET', '/documents/{document_id}/extraction', ids=inv_ids).json()
            invoke('POST', '/documents/{document_id}/reviews', 204, ids=inv_ids,
                   json={'decision': 'Accepted', 'notes': 'Synthetic invoice verified during the live check.', 'fields': fields})
            assert invoke('GET', '/documents/{document_id}', ids=inv_ids).json()['status'] == 'Accepted'
            assert len(invoke('GET', '/documents', params={'limit': 2}).json()['items']) == 2
            assert invoke('GET', '/documents/{document_id}/export.json', ids=inv_ids).json()['reviews'][0]['decision'] == 'Accepted'
            assert '103.00' in invoke('GET', '/documents/{document_id}/export.csv', ids=inv_ids).text
            template = invoke('GET', '/transformations/templates/{target}', ids={'target': 'invoice'}).json()
            assert template['target'] == 'invoice' and template['incomplete']
            identifier = invoke('POST', '/documents/{document_id}/transform/{target}', 202,
                                ids=inv_ids | {'target':'invoice'}).json()['jobId']
            deadline = monotonic() + 180
            while monotonic() < deadline:
                job = invoke('GET', '/jobs/{job_id}', ids={'job_id':identifier}).json()
                assert job['status'] != 'failed', job.get('error')
                if job['status'] == 'completed':
                    break
                sleep(0.2)
            assert job['status'] == 'completed'
            persisted = job['result']['draftId']
            saved_ids.append(persisted)
            draft = invoke('POST', '/transformations/validate', json=job['result']['draft']).json()
            assert next(field['value'] for field in draft['fields'] if field['key'] == 'invoice_number') == 'INV-2048'
            assert invoke('POST', '/transformations/export/{format}', ids={'format':'pdf'}, json=draft).content.startswith(b'%PDF')
            assert invoke('GET', '/documents/{document_id}', ids=inv_ids).json()['status'] == 'Accepted'
            persisted_ids = {'draft_id': persisted}
            opened = invoke('GET', '/drafts/{draft_id}', ids=persisted_ids).json()
            assert opened['source_id'] == invoice and opened['original'] == draft
            listed = invoke('GET', '/drafts', params={'query':opened['name'],'target':'invoice'}).json()
            assert any(entry['id'] == persisted for entry in listed['items'])
            empty = invoke('POST', '/drafts', 201, json={'target':'report'}).json()
            saved_ids.append(empty['id'])
            empty_ids = {'draft_id':empty['id']}
            empty['draft']['fields'][0].update(value='Synthetic API report', origin='manual')
            saved = invoke('POST', '/drafts/{draft_id}/save', ids=empty_ids, json={
                'revision':1, 'mutation_id':str(uuid4()), 'draft':empty['draft'],
            }).json()
            assert saved['revision'] == 2 and saved['name'] == 'Synthetic API report'
            renamed = invoke('POST', '/drafts/{draft_id}/rename', ids=empty_ids, json={
                'revision':2, 'name':'Synthetic API history',
            }).json()
            copied = invoke('POST', '/drafts/{draft_id}/duplicate', 201, ids=empty_ids, json={'revision':renamed['revision']}).json()
            saved_ids.append(copied['id'])
            exported = invoke('POST', '/drafts/{draft_id}/export/{format}',
                              ids=empty_ids | {'format':'pdf'}, json={'revision':renamed['revision']})
            assert exported.content.startswith(b'%PDF')
            assert invoke('GET', '/drafts/{draft_id}', ids=empty_ids).json()['status'] == 'exported'
            result = invoke('POST', '/playground', json={'prompt': 'What is two plus two? Reply with the digit only.'}).json()
            assert '4' in result['answer']

            cloud_status = 401 if invoke('GET', '/status').json()['cloud'] else 503
            invoke('POST', '/documents/{document_id}/cloud-sync', cloud_status, ids=inv_ids, json={'consent': True})
            invoke('DELETE', '/documents/{document_id}/cloud-sync', cloud_status, ids=inv_ids)

            def stats(report, observed):
                return {key: report[key] for key in ('kind', 'fields', 'data', 'issues', 'custom', 'elapsedMs', 'inferenceMs', 'raw')} | {'observedStages': observed}

            measurements = {'digital': stats(invoice_report, stages), 'scan': stats(scan_report, scan_stages),
                            'png': stats(receipt_report, receipt_stages), 'jpeg': stats(jpeg_report, jpeg_stages),
                            'text': stats(general, general_stages), 'playground': result}
        finally:
            for identifier in saved_ids:
                ids = {'draft_id':identifier}
                row = invoke('GET', '/drafts/{draft_id}', ids=ids).json()
                invoke('DELETE', '/drafts/{draft_id}', 204, ids=ids, params={'revision':row['revision']})
            for identifier in created:
                invoke('DELETE', '/documents/{document_id}', 204, ids={'document_id': identifier})
        assert not remaining, remaining
        print(json.dumps({'operations': sum(len(operations) for operations in api.values()), 'benchmarks': measurements}, indent=2, ensure_ascii=True))


if __name__ == '__main__':
    verify()
