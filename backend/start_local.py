"""Windows local launcher. Reuse healthy services and own only new processes."""
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

import httpx

from vertix.config import Settings

BACKEND = Path(__file__).resolve().parent
FRONTEND = BACKEND.parent / 'frontend'
SITE = 'http://127.0.0.1:5173'
API = 'http://127.0.0.1:8000/api/v1'


def local_frontend(client):
    # Check the effective Vite mode before reusing a server on the same port.
    source = client.get(SITE + '/src/services/workspace.ts').text
    _, marker, config = source.partition('import.meta.env = ')
    if not marker or 'createHttpService' not in source or 'demoService' not in source:
        return False
    env, _ = json.JSONDecoder().raw_decode(config)
    return (env.get('VITE_WORKSPACE_MODE') in (None, '', 'local')
            and (env.get('VITE_API_BASE_URL') or API).rstrip('/') == API)


def launch(client, children):
    settings = Settings(mode='local', AI_PROVIDER='ollama')
    ollama = settings.ollama_url.rstrip('/')

    def ensure(name, ready, command, cwd, **overrides):
        def check():
            try:
                return ready()
            except (httpx.HTTPError, ValueError, AttributeError):
                return False

        if check():
            print(f'{name} already running.')
            return
        print(f'Starting {name}...')
        process = subprocess.Popen(command, cwd=cwd, env={**os.environ, **overrides},
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        children.append(process)
        deadline = time.monotonic() + 40
        while process.poll() is None and time.monotonic() < deadline:
            if check():
                return
            time.sleep(0.4)
        raise RuntimeError(f'{name} could not start. Check its port and close any conflicting server.')

    if not (FRONTEND / 'node_modules/vite/bin/vite.js').is_file() or not shutil.which('node'):
        raise RuntimeError('Install Node.js and run npm.cmd ci in frontend first.')
    ensure('Ollama', lambda: isinstance(client.get(ollama + '/api/tags').json().get('models'), list),
           ['ollama.exe', 'serve'], BACKEND, OLLAMA_HOST=ollama)
    ensure('FastAPI on port 8000', lambda: client.get(API + '/health').json() == {'status': 'ok', 'database': 'ready'}
           and client.get(API + '/storage').json().get('persistence') == 'local-sqlite',
           [sys.executable, '-B', '-m', 'uvicorn', 'vertix.app:app', '--host', '127.0.0.1', '--port', '8000',
            '--no-proxy-headers', '--no-access-log', '--limit-concurrency', '16', '--timeout-graceful-shutdown', '5'],
           BACKEND, VERTIX_MODE='local', AI_PROVIDER='ollama')
    model = client.get(API + '/ollama/status').json()
    if model.get('model') != settings.model or not model.get('available'):
        raise RuntimeError('Local model unavailable. Check ollama list and VERTIX_MODEL, then restart the API.')
    if not client.get(API + '/ocr/status', timeout=15).json().get('available'):
        print('OCR unavailable. Install Tesseract with English support for scans.')
    ensure('Vertix on port 5173', lambda: local_frontend(client),
           ['node.exe', 'node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5173',
            '--strictPort', '--bypass-lock'], FRONTEND, VITE_WORKSPACE_MODE='local', VITE_API_BASE_URL=API)


def main():
    children = []
    try:
        with httpx.Client(trust_env=False, timeout=httpx.Timeout(5, connect=0.6)) as client:
            launch(client, children)
        print(f'Local Vertix ready at {SITE}   API: {API}/health')
        if '--no-browser' not in sys.argv:
            os.startfile(SITE)
        if children:
            print('Keep this window open. Press Ctrl+C to stop services started here.')
            while all(child.poll() is None for child in children):
                time.sleep(1)
            raise RuntimeError('A local service stopped. Restart Vertix to reconnect.')
    except KeyboardInterrupt:
        pass
    except RuntimeError as error:
        sys.exit(str(error))
    except FileNotFoundError:
        sys.exit('Check that Ollama and Node.js are installed and on PATH.')
    except (OSError, ValueError, httpx.HTTPError):
        sys.exit('Check backend/.env and the local Ollama and FastAPI health endpoints.')
    finally:
        for child in reversed(children):
            if child.poll() is None:
                # The Windows venv launcher and Ollama can each have worker children.
                # Allow console Ctrl+C to finish normally before cleaning up that tree.
                try:
                    child.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    subprocess.run(['taskkill.exe', '/PID', str(child.pid), '/T', '/F'],
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


if __name__ == '__main__':
    main()
