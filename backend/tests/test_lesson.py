import asyncio
from types import SimpleNamespace

import pytest

from vertix.chapters import Batch, Lesson, Lessons, chapters
from vertix.errors import VertixError
from vertix.presentation_media import rank_video
from vertix.presentations import Brief, count_for


def test_long_lecture_and_source_checks(monkeypatch):
    brief = Brief(prompt='22 slides', purpose='Academic', detail='Balanced', style='Editorial',
                  audience='Students', language='English', count=0, graphics=True, images=False)
    assert count_for(brief, []) == 22
    request = Batch(brief=brief, topics=[dict(heading='Attention', text='Queries assign weights to keys.')])
    lesson = Lesson(explanation='Queries assign weights.', notes='Discuss queries.', question='What gets a weight?',
                    answer='Each key.')
    result = Lessons(pages=[lesson])

    async def generate(*args):
        return result

    monkeypatch.setattr('vertix.chapters.infer', generate)
    assert asyncio.run(chapters(SimpleNamespace(), request))[0].question == lesson.question
    lesson.answer = 'All 999 keys.'
    with pytest.raises(VertixError, match='unsupported value'):
        asyncio.run(chapters(SimpleNamespace(), request))
    result.pages.append(lesson)
    with pytest.raises(VertixError, match='skipped'):
        asyncio.run(chapters(SimpleNamespace(), request))


def test_media_requires_matching_subject_and_verified_duration():
    entry = dict(id='TESTonly123', snippet=dict(title='Self attention explained', channelTitle='Test Academy'),
                 status=dict(privacyStatus='public', uploadStatus='processed'),
                 contentDetails=dict(duration='PT10M'))
    assert rank_video(entry, 'masked self attention', 'en') is None
    assert rank_video(entry, 'self attention', 'en')
    entry['contentDetails'] = {}
    assert rank_video(entry, 'self attention', 'en') is None
