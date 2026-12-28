"""Start the existing demo behind an HTTPS tunnel or reverse proxy."""
import argparse
import base64
import getpass
import hmac
import os
import secrets
from http.cookies import CookieError, SimpleCookie
from pathlib import Path
from urllib.parse import urlsplit

import server


def launch():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--origin', required=True, help='Exact public HTTPS origin')
    parser.add_argument('--port', required=True, type=int, help='Loopback port for the proxy')
    parser.add_argument('--data', required=True, type=Path, help='Dedicated beta directory')
    parser.add_argument('--local', action='store_true', help='Rehearse directly on this computer over HTTP')
    parser.add_argument('--shared-local-password', action='store_true', help='Prompt for one password for all accounts in a new local rehearsal')
    parser.add_argument('--invite', action='store_true', help='Use a random invite link for guest access and a shared staff password')
    args = parser.parse_args()
    if args.shared_local_password and not args.local:
        parser.error('A shared password is only enabled for a local rehearsal.')
    if args.invite and args.local:
        parser.error('An invite preview requires HTTPS.')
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
    invite_file = data / 'invite-token.txt'
    shared = args.shared_local_password or args.invite
    if invite_file.exists() and not args.invite:
        parser.error('This data directory requires invite mode.')
    shared_password = None
    if not access_file.is_file():
        if any(data.iterdir()):
            parser.error('Choose an empty directory for a new beta.')
        if shared:
            shared_password = getpass.getpass('Shared rehearsal password: ')
            if not shared_password or shared_password != shared_password.strip():
                parser.error('Enter a nonempty password without leading or trailing whitespace.')
        access_file.write_text('reviewer ' + (shared_password or secrets.token_urlsafe(18)) + '\n')
    elif not (data / 'demo-accounts.txt').is_file() and (data / 'tour.db').exists():
        parser.error('The beta database and its generated accounts must stay together.')
    access = access_file.read_text().strip().split(' ', 1)
    if len(access) != 2 or not access[1] or (len(access[1]) < 20 and not shared):
        parser.error('A generated preview credential is required.')
    if shared:
        shared_password = access[1]
    expected = b'Basic ' + base64.b64encode(':'.join(access).encode())
    invite_path = None
    invite_session = None
    if args.invite:
        if not invite_file.exists():
            invite_file.write_text(secrets.token_urlsafe(32) + '\n')
        token = invite_file.read_text().strip()
        if len(token) != 43 or not token.isascii() or not all(c.isalnum() or c in '-_' for c in token):
            parser.error('The invite token file must contain a generated invite token.')
        invite_path = ('/invite/' + token).encode()
        invite_session = secrets.token_urlsafe(32)

    class Preview(server.Handler):
        def authorized(self, *, redeem=False):
            if self.headers.get('Host') != public.netloc:
                self.reply(403, {'error': 403})
                return False
            if invite_session is not None:
                if redeem and hmac.compare_digest(self.path.encode(), invite_path):
                    cookie = f'__Host-beta={invite_session}; Path=/; HttpOnly; SameSite=Lax; Max-Age=28800'
                    self.send_response(303)
                    self.send_header('Location', '/')
                    self.send_header('Set-Cookie', cookie + '; Secure')
                    self.send_header('Cache-Control', 'no-store')
                    self.send_header('Content-Length', '0')
                    self.end_headers()
                    return False
                try:
                    cookie = SimpleCookie(self.headers.get('Cookie', '')).get('__Host-beta')
                except CookieError:
                    cookie = None
                if not cookie or not hmac.compare_digest(cookie.value.encode(), invite_session.encode()):
                    self.reply(404, {'error': 404})
                    return False
                return True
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
            if self.authorized(redeem=True):
                super().do_GET()

        def do_POST(self):
            if self.authorized():
                super().do_POST()

        def request_origin(self):
            return args.origin

        def end_headers(self):
            self.send_header('X-Robots-Tag', 'noindex, nofollow')
            self.send_header('Referrer-Policy', 'no-referrer')
            super().end_headers()

        def log_message(self, format, *args):
            if invite_path is not None:
                args = tuple(arg.replace(invite_path.decode(), '/invite/[redacted]') if isinstance(arg, str) else arg for arg in args)
            super().log_message(format, *args)

        def reply(self, status, data, mime='application/json', cookie=None):
            if cookie and not args.local:
                cookie += '; Secure'
            super().reply(status, data, mime, cookie)

    server.DATA = data
    server.init(strong_accounts=True, demo_password=shared_password)
    with server.ThreadingHTTPServer(('127.0.0.1', args.port), Preview) as app:
        print(f'Protected beta listening on 127.0.0.1:{args.port}', flush=True)
        app.serve_forever()


if __name__ == '__main__':
    launch()
