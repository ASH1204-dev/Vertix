"""Fixed-host, opt-in public topic searches. No URLs or document bodies accepted."""
import asyncio
import base64
import html
import io
import json
import re
from collections import deque
from time import monotonic
from urllib.parse import quote, urlsplit

import httpx
from PIL import Image, ImageOps
from pydantic import Field

from .errors import VertixError
from .presentations import Record, terms
from .providers import bounded_json

VIDEO = re.compile(r'[-_0-9A-Za-z]{11}')
YOUTUBE = 'https://www.googleapis.com/youtube/v3/'
COMMONS = 'https://commons.wikimedia.org/'
LICENSES = {'CC0', 'Public domain', 'CC BY 4.0', 'CC BY 3.0', 'CC BY 2.0', 'CC BY 2.5'}


class Search(Record):
    topic: str = Field(min_length=2, max_length=55, pattern=r'^\p{L}[\p{L}\p{M}\d]*(?:[ -][\p{L}\p{M}\d]+){0,5}$')
    language: str = Field(pattern=r'^[a-z]{2}$')
    images: bool
    videos: bool


def clean(value):
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]*>', '', html.unescape(value))).strip()


def jpeg(content):
    with Image.open(io.BytesIO(content), formats=['JPEG', 'PNG']) as source:
        w, h = source.size
        if w * h > 2_000_000 or min(w, h) < 180:
            return None
        source.thumbnail((960, 800))
        with ImageOps.exif_transpose(source) as rotated:
            output = io.BytesIO()
            rotated.convert('RGB').save(output, format='JPEG', quality=87)
            return 'data:image/jpeg;base64,' + base64.b64encode(output.getvalue()).decode()


async def commons(client, topic):
    data = await bounded_json(client, 'GET', COMMONS + 'w/api.php', limit=150_000, params={
        'action': 'query', 'format': 'json', 'generator': 'search', 'gsrnamespace': 6, 'gsrlimit': 5,
        'gsrsearch': topic + ' filetype:bitmap', 'prop': 'imageinfo', 'iiprop': 'url|extmetadata|mime',
        'iiurlwidth': 960, 'iiextmetadatafilter': 'LicenseShortName|Artist|ImageDescription',
    })
    words = terms(topic)
    for page in sorted(data.get('query', {}).get('pages', {}).values(), key=lambda x: x['index']):
        info = page['imageinfo'][0]
        metadata = info['extmetadata']
        license_name = metadata.get('LicenseShortName', {}).get('value')
        creator = clean(metadata.get('Artist', {}).get('value', ''))
        title = page['title']
        description = clean(metadata.get('ImageDescription', {}).get('value', ''))
        if (license_name not in LICENSES or not creator or len(creator) > 68 or len(title) > 95 or
                not words or not words <= terms(title + ' ' + description) or
                info.get('mime') not in ('image/jpeg', 'image/png')):
            continue
        path = info.get('thumburl', '')
        url = urlsplit(path)
        if (url.scheme != 'https' or url.netloc not in {'upload.wikimedia.org', 'thumb.wikimedia.org'} or
                not url.path.startswith('/wikipedia/commons/thumb/') or url.fragment):
            continue
        thumbnail = url._replace(query='').geturl()
        async with client.stream('GET', thumbnail, headers={'Accept-Encoding': 'identity'}) as response:
            response.raise_for_status()
            if response.headers.get('content-type') not in ('image/jpeg', 'image/png') or response.headers.get('content-encoding'):
                continue
            content = bytearray()
            async for chunk in response.aiter_bytes(chunk_size=65536):
                content.extend(chunk)
                if len(content) > 1_500_000:
                    break
            else:
                image = await asyncio.to_thread(jpeg, content)
                if image:
                    return {'data': image, 'credit': f'{creator} · {license_name} · resized',
                            'url': COMMONS + 'wiki/' + quote(title.replace(' ', '_')), 'alt': title}
    return None


def rank_video(item, topic, lang):
    snippet = item['snippet']
    if (not VIDEO.fullmatch(item.get('id', '')) or item['status'].get('privacyStatus') != 'public' or item['status'].get('uploadStatus') != 'processed'
            or snippet.get('liveBroadcastContent', 'none') != 'none'):
        return None
    duration = re.fullmatch(r'PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?', item['contentDetails'].get('duration', ''))
    if not duration:
        return None
    h, m, s = (int(n or 0) for n in duration.groups())
    if not 60 <= 3600*h + 60*m + s <= 5400:
        return None
    clock = (f'{h}:' if h else '') + f'{m:02}:{s:02}'
    title = clean(snippet['title'])
    channel = clean(snippet['channelTitle'])
    language = snippet.get('defaultAudioLanguage', snippet.get('defaultLanguage', ''))[:2]
    words = terms(topic) - {'explained','basics','introduction','overview','tutorial'}
    title_words = terms(title)
    common = words & title_words
    required = words & {'masked', 'causal', 'positional', 'query', 'key', 'value', 'multi', 'head', 'architecture'}
    if not required <= title_words:
        return None
    if (not common or len(common) < len(words) * .5 or len(title) > 110 or len(channel) > 90 or
            (language and language != lang)):
        return None
    educational = snippet.get('categoryId') in ('27', '28') or re.search(
        r'lecture|tutorial|explained|lesson|course|learn|introduction|university', title + ' ' + channel, re.I)
    if not educational:
        return None
    if re.search(r'#shorts|full course|interview questions|certification|earn money', title, re.I):
        return None
    score = (len(common) * 4 + (language == lang) * 2 + bool(clock) + (snippet.get('categoryId') == '27')
             + 5*(topic.lower() in title.lower()) + 2*bool(re.search(
                 r'university|academy|statquest|stanford|3blue1brown|MIT OpenCourseWare|deepLearningAI|crashcourse',
                 channel, re.I)) - title.count('|') - max(0,len(title)-74)/10)
    thumb = snippet.get('thumbnails', {}).get('default', {}).get('url','')
    if thumb != f"https://i.ytimg.com/vi/{item['id']}/default.jpg":
        thumb = ''
    return score, {'title': title, 'channel': channel, 'duration': clock,
                   'thumbnail': thumb,
                   'url': 'https://www.youtube.com/watch?v=' + item['id']}


class VideoAccess(Exception):
    pass


async def youtube_json(client, method, headers, params):
    # Only report known reason codes. Error bodies can contain account details.
    data = bytearray()
    async with client.stream('GET',YOUTUBE + method,headers={**headers,'Accept-Encoding':'identity'},params=params) as r:
        async for block in r.aiter_bytes(chunk_size=16384):
            if len(data)+len(block)>500_000:
                raise VideoAccess('YouTube returned an oversized response')
            data.extend(block)
        if r.status_code>=400:
            if r.status_code==429 or any(err in data for err in (b'quotaExceeded',b'dailyLimitExceeded',b'rateLimitExceeded')):
                raise VideoAccess('YouTube quota or rate limit reached')
            if b'accessNotConfigured' in data or b'SERVICE_DISABLED' in data:
                raise VideoAccess('YouTube Data API v3 is disabled for this project')
            if b'API_KEY_INVALID' in data or b'keyInvalid' in data:
                raise VideoAccess('YouTube rejected the configured API key')
            if r.status_code==403:
                raise VideoAccess('YouTube denied access. Check API key restrictions')
            raise VideoAccess(f'YouTube returned HTTP {r.status_code}')
    return json.loads(data)


class Resources:
    def __init__(self, key):
        self.key = key
        self.busy = asyncio.Lock()
        self.cache = {}
        self.calls = deque()
        self.cooldown = 0
        self.reason = ''

    async def youtube(self, client, topic, lang):
        now = monotonic()
        cache_key = (' '.join(topic.casefold().replace('-', ' ').split()), lang)
        self.cache = {k: v for k, v in self.cache.items() if v[0] > now}
        if cache_key in self.cache:
            return self.cache[cache_key][1]
        if not self.key:
            return None, 'YouTube key not configured'
        while self.calls and self.calls[0] < now - 86400:
            self.calls.popleft()
        if now < self.cooldown:
            return None, self.reason + ' · search budget paused'
        if len(self.calls) >= 80:
            return None, 'YouTube search budget reached'
        self.calls.append(now)
        # Header keeps credentials out of URL logs.
        headers = {'X-Goog-Api-Key': self.key.get_secret_value()}
        suffix = {'en': 'explained lecture', 'es': 'explicación', 'fr': 'cours', 'de': 'erklärt',
                  'hi': 'व्याख्या', 'ta': 'விளக்கம்', 'ja': '解説', 'pt': 'aula'}.get(lang, '')
        try:
            result = await youtube_json(client, 'search', headers, {
                'type': 'video', 'part': 'snippet', 'q': f'{topic} {suffix}', 'safeSearch': 'strict',
                'relevanceLanguage': lang, 'maxResults': 10,
                'fields':'items(id/videoId)'})
            ids = [i['id']['videoId'] for i in result['items'] if VIDEO.fullmatch(i['id']['videoId'])]
            ranked = []
            if ids:
                details = await youtube_json(client,'videos',headers,{'id': ','.join(ids), 'part': 'snippet,contentDetails,status',
                    'fields':'items(id,snippet(title,channelTitle,categoryId,defaultAudioLanguage,defaultLanguage,liveBroadcastContent,thumbnails/default/url),contentDetails/duration,status(privacyStatus,uploadStatus))'})
                ranked = [v for i in details['items'] if i['id'] in ids and (v := rank_video(i, topic, lang))]
        except VideoAccess as error:
            self.cooldown = now + 900
            self.reason = str(error)
            return None, self.reason
        answer = (max(ranked, key=lambda pair: pair[0])[1], '') if ranked else (None, 'No verified video found')
        self.cache[cache_key] = (now + 900, answer)
        asyncio.get_running_loop().call_later(900, self.cache.pop, cache_key, None)
        return answer

    async def lookup(self, query):
        if self.busy.locked():
            raise VertixError('Resource lookup is busy. Try again shortly.', 429)
        image = video = None
        status = ''
        async with self.busy, httpx.AsyncClient(timeout=5, trust_env=False, follow_redirects=False,
                headers={'User-Agent': 'VertixStudio/1.0 (https://github.com/ASH1204-dev/Vertix)'}) as client:
            if query.videos:
                try:
                    async with asyncio.timeout(10):
                        video, status = await self.youtube(client, query.topic, query.language)
                except (TimeoutError,httpx.TimeoutException):
                    status = 'YouTube lookup timed out'
                except httpx.HTTPError:
                    status = 'YouTube connection unavailable'
                except (TypeError, ValueError, KeyError, AttributeError, IndexError):
                    status = 'YouTube returned incomplete metadata'
            if query.images:
                try:
                    async with asyncio.timeout(8):
                        image = await commons(client, query.topic)
                except (httpx.HTTPError, TypeError, ValueError, TimeoutError, KeyError, AttributeError, IndexError,
                        OSError, Image.DecompressionBombError):
                    pass
        return {'image': image, 'video': video, 'status': status}
