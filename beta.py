"""Start the existing demo behind an HTTPS tunnel or reverse proxy."""
import argparse
import base64
import hmac
import os
import secrets
from pathlib import Path
from urllib.parse import urlsplit

import server


def launch():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--origin', required=True, help='Exact public HTTPS origin')
    parser.add_argument('--port', required=True, type=int, help='Loopback port for the proxy')
    parser.add_argument('--data', required=True, type=Path, help='Dedicated beta directory')
    parser.add_argument('--local', action='store_true', help='Rehearse directly on this computer over HTTP')
    args = parser.parse_args()
    public = urlsplit(args.origin)
    if args.local and args.origin != f'http://127.0.0.1:{args.port}':
        parser.error('Local rehearsal must use http://127.0.0.1 with the selected port.')
    if not args.local and (public.scheme != 'https' or not public.hostname or public.username or public.password
            or public.path or public.query or public.fragment):
        parser.error('Use an HTTPS origin without a trailing slash or path.')
    data = args.data.resolve()
    os.umask(0o077)
    data.mkdir(mode=0o700, parents=True, exist_ok=True)
    access_file = data / 'preview-access.txt'
    if not access_file.is_file():
        if any(data.iterdir()):
            parser.error('Choose an empty directory for a new beta.')
        access_file.write_text('reviewer ' + secrets.token_urlsafe(18) + '\n')
    elif not (data / 'demo-accounts.txt').is_file() and (data / 'tour.db').exists():
        parser.error('The beta database and its generated accounts must stay together.')
    access = access_file.read_text().strip().split(' ', 1)
    if len(access) != 2 or len(access[1]) < 20:
        parser.error('A generated preview credential is required.')
    expected = b'Basic ' + base64.b64encode(':'.join(access).encode())

    class Preview(server.Handler):
        def authorized(self):
            if self.headers.get('Host') != public.netloc:
                self.reply(403, {'error': 403})
                return False
            actual = self.headers.get('Authorization', '').encode()
            if hmac.compare_digest(actual, expected):
                return True
            self.send_response(401)
            self.send_header('WWW-Authenticate', 'Basic realm="Exploriamo private beta", charset="UTF-8"')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return False

        def do_GET(self):
            if self.authorized():
                super().do_GET()

        def do_POST(self):
            if self.authorized():
                super().do_POST()

        def request_origin(self):
            return args.origin

        def end_headers(self):
            self.send_header('X-Robots-Tag', 'noindex, nofollow')
            super().end_headers()

        def reply(self, status, data, mime='application/json', cookie=None):
            if cookie and not args.local:
                cookie += '; Secure'
            super().reply(status, data, mime, cookie)

    server.DATA = data
    server.init(strong_accounts=True)
    with server.ThreadingHTTPServer(('127.0.0.1', args.port), Preview) as app:
        print(f'Protected beta listening on 127.0.0.1:{args.port}', flush=True)
        app.serve_forever()


if __name__ == '__main__':
    launch()
