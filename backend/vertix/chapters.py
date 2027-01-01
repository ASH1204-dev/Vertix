"""Bounded composition for source-led lessons. The renderer owns geometry and arithmetic."""
from pydantic import Field

from .errors import VertixError
from .presentations import Brief, Record, Short, infer, plain, safe, terms


class Topic(Record):
    heading: Short
    text: str = Field(min_length=1, max_length=2900)


class Batch(Record):
    brief: Brief
    topics: list[Topic] = Field(min_length=1, max_length=4)


class Lesson(Record):
    explanation: str = Field(min_length=1, max_length=240)
    notes: str = Field(min_length=1, max_length=430)
    question: str = Field(min_length=1, max_length=130)
    answer: str = Field(min_length=1, max_length=180)


class Lessons(Record):
    pages: list[Lesson] = Field(min_length=1, max_length=4)


async def chapters(state, item: Batch):
    guide = item.brief.output == 'guide'
    strategy = ('Teach a reasoning step in notes (two sentences, under 42 words). Ask a transfer question. '
                'Explain the answer and correct a likely misconception.' if guide else
                'Write a spoken teaching cue in notes (under 26 words). Ask a check question with a precise answer.')
    task = (f'Write exactly {len(item.topics)} pages, one per ordered source, in order. '
            'Explain a mechanism from each source in plain language in explanation (one sentence, under 19 words). '
            'No digits, equations or headings in any field. Graphics supply the numbers. '
            'Use under 14 words per question and 21 per answer. ' + strategy)
    data = {'audience': item.brief.audience, 'purpose': item.brief.purpose, 'language': item.brief.language,
            'direction': item.brief.prompt, 'sources': [[t.heading, t.text] for t in item.topics]}
    result = await infer(state, Lessons, task, data)
    if len(result.pages) != len(item.topics):
        raise VertixError('The model skipped a section. Retry this group.', 502)
    for page, topic in zip(result.pages, item.topics):
        for field, raw in page.model_dump().items():
            text = plain(raw)
            if not text or not safe(text, topic.text):
                raise VertixError('An unsupported value or reference was found. Retry this group.', 502)
            setattr(page, field, text)
        copy = terms(' '.join(page.model_dump().values()))
        own = terms(topic.heading + ' ' + topic.text)
        for other in item.topics:
            foreign = terms(other.text) - own
            if len(copy & foreign) >= 3 and len(copy & foreign) > len(copy & own):
                raise VertixError('The model combined adjacent sections. Split the group.', 502)
        if item.brief.language == 'English' and not (
            terms(page.explanation + ' ' + page.notes) & terms(topic.heading + ' ' + topic.text)
        ):
            raise VertixError('Check the source match for this section and regenerate.', 502)
    return result.pages
