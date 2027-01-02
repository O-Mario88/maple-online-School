#!/usr/bin/env python3
"""Writes ../platforms.csv: one result for each written case on the web, the iPhone app and the Android app.

Web results come from written-cases.csv (25 and 30 December) and retest.md (31 December). The phones' come only from
what was done in the app itself, written in phones.csv; a case not done there is NOT RUN, never taken from the web.
"""
import csv
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent.parent
WEB = {
    'READ02': ('PASS', '31 Dec, summary.md: the book checks'),
    'READ03': ('PASS', '31 Dec, summary.md: the page colour was lost on a reload, fixed'),
    'READ04': ('PASS', '31 Dec, summary.md: the book checks'),
    'READ07': ('PASS', '31 Dec, summary.md: the book checks'),
    'READ08': ('BLOCKED', 'offline learning is switched off until Edwin opens it'),
    'READ09': ('BLOCKED', 'offline learning is switched off until Edwin opens it'),
    'READ10': ('PASS', '31 Dec, summary.md: a note changed on two devices was overwritten unseen, fixed'),
    'VID02': ('BLOCKED', 'play, seek, speed and transcript work; Maple stores no captions for a real recording'),
    'VID11': ('BLOCKED', 'needs the school\'s Microsoft 365 account'),
}
# The server decides these, the same for every device, so a phone has nothing of its own to show.
SERVER_ONLY = {'J10c', 'J10d', 'AUTH13', 'READ11', 'LIB09', 'PR04', 'PR05', 'PR06', 'PR07', 'SM10', 'EX12', 'ADJ10', 'PT09', 'LIB10'}


def phones():
    """case: (iPhone, Android), each (result, what was seen)."""
    rows = {}
    with open(HERE / 'phones.csv', newline='') as f:
        for x in csv.DictReader(f):
            rows.setdefault(x['id'], {})[x['platform']] = (x['status'], x['seen'])
    return rows


def main():
    retest = (HERE / 'retest.md').read_text()
    repeated = {c.strip() for line in re.findall(r'^- Then repeat: (.*)$', retest, re.M) for c in line.split(',')}
    seen = phones()
    with open(HERE / 'written-cases.csv', newline='') as f:
        cases = list(csv.DictReader(f))
    with open(HERE / 'platforms.csv', 'w', newline='') as f:
        out = csv.writer(f, lineterminator='\n')
        out.writerow(['id', 'what', 'web', 'web_seen', 'iphone', 'iphone_seen', 'android', 'android_seen'])
        for c in cases:
            if c['id'] in WEB:
                web = WEB[c['id']]
            elif c['status'] == 'PASS':
                web = ('PASS', '25 or 30 Dec, handoffs.csv')
            elif {c['id'], *c['met_by'].split()} & repeated:
                web = ('PASS', '31 Dec, retest.md, after a fix')
            else:
                web = (c['status'], 'handoffs.csv')
            row = [c['id'], c['what'], *web]
            for p in ('iphone', 'android'):
                default = ('N/A', 'the server decides it, the same for every device') if c['id'] in SERVER_ONLY else ('NOT RUN', '')
                row += seen.get(c['id'], {}).get(p, default)
            out.writerow(row)


if __name__ == '__main__':
    main()
