"""What both journeys share: calls as a sample person, a row for each expectation, and direct reads of the database.

Settings: JOURNEY_API (http://127.0.0.1:8189/api/v1/), JOURNEY_DB (a throwaway copy, "journey" in its name) and
JOURNEY_ACCOUNTS (the seeder's accounts file). Passwords and tokens are never printed.
"""
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

API = os.environ.get('JOURNEY_API', 'http://127.0.0.1:8189/api/v1/')
DB = os.environ.get('JOURNEY_DB', '')
ACCOUNTS = os.environ.get('JOURNEY_ACCOUNTS', '')
if urllib.parse.urlparse(API).hostname not in ('127.0.0.1', 'localhost') or 'journey' not in DB or not ACCOUNTS:
    sys.exit('Set JOURNEY_DB to a throwaway local database with "journey" in its name, and JOURNEY_ACCOUNTS. The API must be on this computer.')

env = dict(line.rstrip('\n').split('=', 1) for line in open(ACCOUNTS) if '=' in line and not line.startswith('#'))
tokens, rows = {}, []


def request(method, path, body=None, token=None, headers=None):
    r = urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method)
    r.add_header('content-type', 'application/json')
    if token:
        r.add_header('authorization', 'Bearer ' + token)
    for name, value in (headers or {}).items():
        r.add_header(name, value)
    try:
        with urllib.request.urlopen(r, timeout=30) as answer:
            status, out = answer.status, answer.read().decode(errors='replace')
    except urllib.error.HTTPError as e:
        status, out = e.code, e.read().decode(errors='replace')
    try:
        return status, json.loads(out)
    except ValueError:
        return status, out


def token_for(who):
    if who not in tokens:
        status, out = request('POST', 'auth/token/', {'email': env[f'DESIGN_{who.upper()}_EMAIL'], 'password': env['DESIGN_PASSWORD']})
        if status != 200:
            sys.exit(f'sign-in failed for {who}: {status}')
        tokens[who] = out['access']
    return tokens[who]


def tried(who, method, path, body=None, **headers):
    """The status and answer, whatever they are."""
    return request(method, path, body, token_for(who), {k.replace('_', '-'): str(v) for k, v in headers.items()})


def do(who, method, path, body=None, want=(200, 201), **headers):
    """The answer to a call that has to work for the journey to go on."""
    status, out = tried(who, method, path, body, **headers)
    if status not in want:
        sys.exit(f'{who} {method} {path} = {status} {json.dumps(out)[:900]}')
    return out


def ok(step, what, held, seen=''):
    rows.append(bool(held))
    print(('PASS ' if held else 'FAIL ') + step + ' ' + what + ('' if held else '\n      seen: ' + str(seen)[:600]))


def sql(query):
    r = subprocess.run(['psql', '-X', '-A', '-t', '-F', '|', '-v', 'ON_ERROR_STOP=1', DB, '-c', query], capture_output=True, text=True)
    if r.returncode:
        sys.exit(r.stderr)
    return [line.split('|') for line in r.stdout.strip().splitlines() if line]


def until(read, settled, seconds=45):
    end = time.time() + seconds
    while True:
        value = read()
        if settled(value) or time.time() > end:
            return value
        time.sleep(1.5)


def text(answer):
    return json.dumps(answer, ensure_ascii=False)


def key():
    return str(uuid.uuid4())


def finish():
    print(f'\n{sum(rows)} of {len(rows)} held')
    sys.exit(0 if all(rows) else 1)
