"""Start the hosted single-process API without a shell command override."""
import base64
import os
import ssl
import tempfile
from pathlib import Path


def prepare():
    if host := os.getenv('RENDER_EXTERNAL_HOSTNAME'):
        os.environ.setdefault('VERTIX_PUBLIC_HOST', host)
    data = Path(os.environ['VERTIX_DATA_DIR'])
    data.mkdir(mode=0o700, parents=True, exist_ok=True)
    if extra := os.getenv('VERTIX_POOLER_ROOT_CA'):
        # libpq uses sslrootcert=system and sslmode=verify-full. Augment the
        # trust bundle with the configured public CA, never relax verification.
        ca = base64.b64decode(extra.strip(), validate=True)
        ssl.create_default_context(cadata=ca.decode('ascii'))
        roots = Path('/etc/ssl/certs/ca-certificates.crt').read_bytes()
        with tempfile.NamedTemporaryFile(dir=data, delete=False) as bundle:
            bundle.write(roots + b'\n' + ca)
        path = data / 'roots.pem'
        os.replace(bundle.name, path)
        os.environ['SSL_CERT_FILE'] = str(path)


if __name__ == '__main__':
    prepare()
    os.execvp('uvicorn', ['uvicorn', 'vertix.app:app', '--host', '0.0.0.0',
                          '--port', os.environ.get('PORT', '10000'), '--workers', '1',
                          '--no-proxy-headers', '--no-access-log', '--limit-concurrency', '8',
                          '--timeout-graceful-shutdown', '10'])
