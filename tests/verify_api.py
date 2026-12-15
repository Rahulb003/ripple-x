"""Run the suite and verify that every published HTTP operation returned a success."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from starlette.routing import compile_path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def main():
    with tempfile.TemporaryDirectory() as directory:
        os.environ['RIPPLE_DB'] = str(Path(directory) / 'api.sqlite3')
        suite = unittest.defaultTestLoader.discover(str(ROOT / 'tests'))
        from app.server import app
        routes = [(compile_path(path)[0], path, verb.upper())
                  for path, methods in app.openapi()['paths'].items() for verb in methods]
        covered = set()
        original = TestClient.request

        def record(client, method, url, **kwargs):
            response = original(client, method, url, **kwargs)
            if response.is_success:
                for pattern, path, verb in routes:
                    if verb == method.upper() and pattern.fullmatch(response.request.url.path):
                        covered.add((verb, path))
                        break
            return response

        with patch.object(TestClient, 'request', record):
            result = unittest.TextTestRunner(verbosity=1).run(suite)
        missing = sorted({(verb, path) for _, path, verb in routes} - covered)
        print(f'{len(covered)}/{len(routes)} published HTTP operations returned a successful response.')
        for method, path in missing:
            print(f'  Missing {method} {path}')
        return 0 if result.wasSuccessful() and not missing else 1


if __name__ == '__main__':
    sys.exit(main())
