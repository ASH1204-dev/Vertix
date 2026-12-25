import asyncio
import json
from types import SimpleNamespace

import httpx
import pytest
from pydantic import SecretStr

from vertix.config import Settings
from vertix.groq import GROQ_ORIGIN, Groq
from vertix.presentations import FORMULA, data_rows, passages, safe, Passage, understand, grounded
from vertix.presentation_media import Resources, Search, commons
from vertix.schemas import Page
from .fixtures import digital_pdf
from .test_engine import client_for, model_response
from .test_online import online_settings
from .presentation_samples import fixture, samples

API = '/api/v1/presentations/'


@pytest.mark.parametrize('name', samples)
def test_material(name, tmp_path):
    settings = Settings(data_dir=tmp_path)
    if name == 'scan' and not settings.tesseract():
        pytest.skip('Tesseract not installed')
    with client_for(settings) as client:
        result = client.post(API + 'pdf', content=fixture(name))
        assert result.status_code == 200
        parts = result.json()
        assert {s['page'] for s in parts} == set(range(1, len(samples[name])+1))
        assert not list((tmp_path / 'scratch').iterdir())
        for page in parts:
            normalized = lambda s: ' '.join(s.split()).lower()
            assert normalized(samples[name][page['page']-1]) in normalized(page['text'])
        if name == 'math':
            assert any(FORMULA.match(line) for line in parts[0]['text'].splitlines())
        if name == 'business':
            assert data_rows(parts[1]['text'])[1] == ('Central','680',' kWh')
        if name == 'scan':
            assert parts[0]['ocr']


def test_inputs_and_privacy(tmp_path):
    received = []
    def model(request):
        if request.url.path == '/api/tags':
            return model_response(request)
        body = json.loads(request.content)
        received.append(body['messages'][1]['content'])
        outputs = {
            'concept': {'concept':'Plant biology','summary':'Water leaves plants.'},
            'headings': {'headings':['Plant biology','Water transport','Transpiration','Leaf structure','Water loss']},
            'explanation': {'explanation':'Water leaves plants.',
                            'blocks':[{'label':'Roots','detail':'Water moves from roots to leaves.'},
                                      {'label':'Leaves','detail':'Water leaves plants through transpiration.'}],
                            'notes':'Fake figure 999%.', 'composition':'Process'},
        }
        return httpx.Response(200, json={'message': {'content': json.dumps(outputs[next(iter(body['format']['properties']))])}})
    with client_for(Settings(data_dir=tmp_path),model) as c:
        def post(path, data):
            result=c.post(API+path,json=data)
            assert result.status_code == 200, result.text
            assert result.headers['cache-control']=='no-store'
            return result.json()
        brief=dict(prompt='Teach plant biology in five slides',purpose='Teaching',audience='Students',language='English',
                   style='Academic',count=0,detail='Concise',graphics=True,images=True)
        notes=post('notes',{'text':'Plant biology\nWater leaves plants through transpiration.'})
        assert notes[0]['page']==0
        pdf=c.post(API+'pdf',content=digital_pdf('Plant biology\nWater moves from roots to leaves.',count=12)).json()
        assert len(pdf)==12
        for material in ([],notes,pdf):
            sections=[post('understand',s) for s in material]
            plan=dict(brief=brief,sections=sections)
            steps=post('outline',plan)
            assert len(steps)==5
            assert set(i for s in steps for i in s['refs']) == set(range(len(material)))
            slide=post('compose',dict(**plan,step=steps[1]))
            assert not slide['notes']
            assert slide['layout']=='Process'
            assert 'plant biology' in received[-1].casefold()
            if sections:
                assert json.loads(received[-1])['evidence'][0] in sections[0]['text']
                assert slide['evidence'][0]['quote'] in material[0]['text']
        assert c.post(API+'pdf',content=b'not pdf').status_code==415
        assert len(c.post(API+'pdf',content=digital_pdf(count=35)).json())==35
        assert c.post(API+'pdf',content=digital_pdf(count=36)).status_code==422
        assert c.post(API+'pdf',content=b'x'*(8*1024*1024+1)).status_code==413
        assert c.post(API+'notes',json={'text':'x'*140001}).status_code==422
        assert c.post(API+'notes',json={'text':'photosynthesis '*1000}).is_success
        assert not list((tmp_path/'scratch').iterdir())
        assert c.post(API+'resources',json={'topic':'https://example.org','language':'en','images':True,'videos':True}).status_code==422
        assert not c.get('/api/v1/documents').json()['items']


def test_no_truncation_or_fabrication():
    text='An important finding. '*540+'Final observation.'
    parts=passages([Page(page=1,source='pdf_text',text=text)])
    assert ' '.join(' '.join(p.text for p in parts).split()) == ' '.join(text.split())
    assert not safe('Growth of 42%', 'Growth of 12%')
    assert not safe('See https://example.org', 'Nothing here')
    assert not data_rows('Day 1\nNight 400 kWh')
    assert not safe('Watch the YouTube introduction', '')
    assert not grounded('This shows a regional trend.', 'The study cannot establish a regional trend.', 'English')
    from vertix.presentations import Brief, plain
    assert plain('**Example** and [text](https://example.org)')=='Example and text'
    params=dict(output='guide',purpose='Academic',audience='Students',language='English',style='Academic',
                count=5,detail='Concise',graphics=True,images=True)
    assert len(Brief(prompt='review '*400,**params).prompt.split())==400
    with pytest.raises(ValueError):
        Brief(prompt='review '*401,**params)


def test_presentation_groq_quota_and_validation(tmp_path):
    async def run():
        settings=online_settings(tmp_path)
        reserved=[]
        async def reserve(count):
            reserved.append(count)
        def answer(request):
            body=json.loads(request.content)
            schema=body['response_format']['json_schema']
            assert schema['strict'] and set(schema['schema']['required'])=={'concept','summary'}
            assert body['model']==settings.groq_model
            return httpx.Response(200,json={'choices':[{'finish_reason':'stop','message':{'content':
                json.dumps({'concept':'Solar energy','summary':'Rooftop solar generation.'})}}]})
        async with httpx.AsyncClient(base_url=GROQ_ORIGIN,transport=httpx.MockTransport(answer)) as client:
            state=SimpleNamespace(settings=settings,provider=Groq(settings,client,reserve))
            section=await understand(state,Passage(page=1,text='Rooftop solar generation.'))
            assert section.page==1 and section.summary==section.text
            assert len(reserved)==1 and reserved[0]<settings.minute_inference_tokens
    asyncio.run(run())


def test_videos_and_fixed_image_hosts():
    calls=[]
    key=SecretStr('synthetic-key')
    def handler(req):
        calls.append(req.url.host)
        assert 'synthetic-key' not in str(req.url)
        if req.url.host=='commons.wikimedia.org':
            return httpx.Response(200,json={'query':{'pages':{'1':{'title':'File:Solar energy','index':1,
                'imageinfo':[{'thumburl':'https://example.invalid/bad','mime':'image/png',
                              'extmetadata':{'Artist':{'value':'Author'},'LicenseShortName':{'value':'CC0'}}}]}}}})
        assert req.headers['X-Goog-Api-Key']=='synthetic-key'
        if req.url.path.endswith('search'):
            return httpx.Response(200,json={'items':[{'id':{'videoId':'TESTonly123'}}]})
        return httpx.Response(200,json={'items':[{'id':'TESTonly123','snippet':{
            'title':'Solar energy explained','categoryId':'27','channelTitle':'Science','defaultAudioLanguage':'en-US'},
            'contentDetails':{'duration':'PT8M42S'},'status':{'privacyStatus':'public','uploadStatus':'processed'}}]})
    async def run():
        service=Resources(key)
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            assert await commons(client,'Solar energy') is None
            answer,status=await service.youtube(client,'Solar energy','en')
            assert not status and answer['duration']=='08:42'
            assert answer['url'].endswith('TESTonly123')
            assert (await service.youtube(client,'SOLAR ENERGY','en'))[0]==answer
            assert calls==['commons.wikimedia.org','www.googleapis.com','www.googleapis.com']
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(429))) as client:
            assert 'quota' in (await service.youtube(client,'Gravity','en'))[1]
            assert 'budget' in (await service.youtube(client,'Gravity','en'))[1]
        result=await Resources(None).lookup(Search(topic='Gravity',language='en',images=False,videos=True))
        assert not result['video'] and 'not configured' in result['status']
    asyncio.run(run())


def test_model_failure(tmp_path):
    def bad(request):
        if request.url.path=='/api/tags':
            return model_response(request)
        return httpx.Response(200,json={'message':{'content':'invalid'}})
    with client_for(Settings(data_dir=tmp_path),bad) as client:
        res=client.post(API+'understand',json={'page':1,'text':'Private example.'})
        assert res.status_code==502 and 'Private example' not in res.text


def test_guide_chapters_keep_all_chunks_of_each_page(monkeypatch):
    from vertix import presentations as studio
    assert studio.facts('To evaluate a model, first decide\nwhether its target is a category.')==[
        'To evaluate a model, first decide whether its target is a category.']
    async def infer(*args):
        return studio.Narrative(headings=['Plant biology','How plants grow'])
    monkeypatch.setattr(studio,'infer',infer)
    brief=studio.Brief(prompt='One chapter per source page',output='guide',purpose='Academic',detail='Balanced',
                       style='Academic',audience='Students',language='English',count=0,graphics=True,images=False)
    sections=[studio.Section(page=n,text=text,heading=text,concept=text,summary=text)
              for n,text in [(1,'Leaf structure'),(1,'Light absorption'),(2,'Water transport')]]
    steps=asyncio.run(studio.plan(None,studio.Plan(brief=brief,sections=sections)))
    assert [s.refs for s in steps]==[[0,1],[2]]
    assert [s.heading for s in steps]==['Leaf structure','Water transport']
    for section in sections:
        section.heading=f'Class notes Unit {section.page}'
        section.text=section.heading+'\n'+section.text
    assert studio.page_titles(sections)=={1:'Leaf structure',2:'Water transport'}


def test_repair_generic_and_unfinished_points(monkeypatch):
    from vertix import presentations as studio
    attempts=[]
    async def infer(*args):
        attempts.append(1)
        pairs=[('Objective','Explain the lesson.'),('Risk','Costs include over-')] if len(attempts)==1 else [
            ('Sender','Check where the message came from.'),('Contents','Examine the message for unusual requests.')]
        return studio.Writing(explanation='A spam filter uses patterns.',notes='',composition='Comparison',
                              blocks=[studio.Block(label=l,detail=d) for l,d in pairs])
    monkeypatch.setattr(studio,'infer',infer)
    brief=studio.Brief(prompt='Spam filters',purpose='Teaching',detail='Balanced',style='Editorial',audience='Students',
                       language='English',count=1,graphics=True,images=False)
    step=studio.Step(heading='Identifying spam',layout='Comparison',refs=[])
    slide=asyncio.run(studio.compose(None,studio.Compose(brief=brief,sections=[],step=step)))
    assert len(attempts)==2
    assert [b.label for b in slide.blocks]==['Sender','Contents']
    repeated=studio.Compose(brief=brief,sections=[],step=step,previous=[slide.explanation])
    replacement=asyncio.run(studio.compose(None,repeated))
    assert replacement.explanation=='Check where the message came from.'
    assert replacement.warning and len(attempts)==4


def test_parallel_headings_are_grouped_before_individual_lessons():
    from vertix.presentations import refine_lesson
    names=['Introduction to Waves','What are Waves','Sound waves','Ocean waves','Light waves',
           'Applications of Waves','Worked example in optics','Mechanisms','Examples','Conclusions']
    result=refine_lesson(names)
    assert len(result)==len(names) and result[2]=='Types of Waves'
    assert result[-2:]==['How to evaluate Waves','Key takeaways from Waves']
    names[7:9]=['Key Concepts in Light waves','Applications of Light waves']
    assert refine_lesson(names)==result
    names[6]='A walkthrough example in optics'
    assert refine_lesson(names)[-2]=='How to evaluate Waves'


def test_source_labels_stay_attached_to_their_explanations():
    from vertix.presentations import labeled_points, sentence
    assert sentence('A model can overfit. To address this it should be',155)=='A model can overfit.'
    assert sentence('A model can overfit. To prevent overfitting, techniques like',155)=='A model can overfit.'
    section=Passage(page=1,text='Leaf. It absorbs sunlight.\nRoot: It absorbs water and\nminerals from soil.')
    points=labeled_points([section],'Plant organs')
    assert [p.label for p in points]==['Leaf','Root']
    assert points[-1].detail=='It absorbs water and minerals from soil.'


@pytest.mark.parametrize('code',[403,500])
def test_resource_service_failure_reports_without_leaking_credentials(code):
    async def run():
        service=Resources(SecretStr('test-private-key'))
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _:httpx.Response(
                code,json={'error':{'message':'test-private-key'}}))) as client:
            video,status=await service.youtube(client,'Plant anatomy','en')
            assert video is None and status and 'test-private-key' not in status
    asyncio.run(run())
