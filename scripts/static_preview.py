"""Strict static dist server for root and GitHub Pages project-path tests."""
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1] / 'dist'
MOUNT = os.environ.get('STATIC_MOUNT_PATH', '/')
if not MOUNT.startswith('/') or not MOUNT.endswith('/'):
    raise ValueError('STATIC_MOUNT_PATH must start and end with /')


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        self.serve(super().do_GET)

    def do_HEAD(self):
        self.serve(super().do_HEAD)

    def serve(self, method):
        path = urlsplit(self.path).path
        if MOUNT != '/' and path == MOUNT[:-1]:
            self.send_response(301)
            self.send_header('Location', MOUNT)
            self.end_headers()
            return
        if not path.startswith(MOUNT):
            self.send_error(404)
            return
        self.path = '/' + self.path[len(MOUNT):]
        method()

    def log_message(self, *_):
        pass


class PreviewServer(ThreadingHTTPServer):
    # Parallel desktop and mobile sessions request chunks and fonts in bursts.
    request_queue_size = 64


if __name__ == '__main__':
    server = PreviewServer(('127.0.0.1', 4173), partial(Handler, directory=str(ROOT)))
    print(f'Serving {ROOT} at http://127.0.0.1:4173{MOUNT}', flush=True)
    server.serve_forever()
