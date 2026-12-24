"""Reproduce the anonymous fleet counts from a local Downwind FAA snapshot."""
import collections
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[1]
FILE = ROOT / 'data' / 'piston-fleet.json'
ALIASES = {
    'CIRRUS DESIGN CORP': 'CIRRUS',
    'RAYTHEON AIRCRAFT COMPANY': 'BEECH',
    'HAWKER BEECHCRAFT CORP': 'BEECH',
    'BEECHCRAFT CORPORATION': 'BEECH',
    'PIPER AIRCRAFT INC': 'PIPER',
    'NEW PIPER': 'PIPER',
    'PIPER AIRCRAFT CORP': 'PIPER',
    'MOONEY AIRCRAFT CORP.': 'MOONEY',
    'MOONEY INTERNATIONAL CORP': 'MOONEY',
    'DIAMOND AIRCRAFT IND INC': 'DIAMOND',
    'DIAMOND AIRCRAFT IND GMBH': 'DIAMOND',
    'AVIAT AIRCRAFT INC': 'AVIAT',
    'CUBCRAFTERS INC': 'CUBCRAFTERS',
    'ICON AIRCRAFT INC': 'ICON',
    'GRUMMAN AMERICAN AVN. CORP.': 'GRUMMAN',
    'GULFSTREAM AMERICAN CORP': 'GRUMMAN',
    'AMERICAN AVIATION': 'GRUMMAN',
    'AMERICAN CHAMPION AIRCRAFT': 'CHAMPION',
    'TAYLORCRAFT AVIATION CORP.': 'TAYLORCRAFT',
}


def key(make, model):
    make = ALIASES.get(make, make)
    if make == 'TEXTRON AVIATION INC':
        make = 'BEECH' if model in ('G36', 'G58') else 'CESSNA'
    if make == 'BELLANCA' and model.startswith(('7','8')):
        make = 'CHAMPION'
    if make in ('ENGINEERING & RESEARCH','ERCO','ERCOUPE'):
        make, model = 'ERCOUPE', model.removeprefix('ERCOUPE ')
    # Kit aircraft usually list the builder as manufacturer.
    rv = re.fullmatch(r'RV[- ]?(\d{1,2})(A|IS|B)?', model)
    if rv:
        make, model = 'VANS', 'RV-' + rv[1] + (rv[2] or '')
    return f'{make} {model}'


def ranking(path):
    counts = collections.Counter()
    with sqlite3.connect(path.resolve().as_uri()+'?mode=ro', uri=True) as db:
        for make, model, n in db.execute("""
            SELECT m.mfr, m.model, count(*) FROM aircraft a
            JOIN model m ON m.code=a.model_code
            JOIN engine e ON e.code=a.engine_code
            WHERE m.kind IN ('4','5') AND m.engines IN (1,2)
              AND e.kind IN ('1','7','8')
            GROUP BY m.mfr, m.model"""):
            counts[key(make, model)] += n
    return sorted(counts.items(), key=lambda pair: (-pair[1], pair[0]))[:200]


if __name__ == '__main__':
    result = ranking(Path(sys.argv[1]))
    if '--check' in sys.argv:
        saved = json.loads(FILE.read_text())
        with Path(sys.argv[1]).open('rb') as db:
            digest = hashlib.sha256()
            for block in iter(lambda: db.read(1024 * 1024), b''):
                digest.update(block)
        if digest.hexdigest() != saved['sqliteSha256']:
            raise SystemExit('Unexpected database release or checksum.')
        if result != [(row['model'], row['count']) for row in saved['ranking']]:
            raise SystemExit('Fleet ranks or counts differ from the recorded release.')
    else:
        print(json.dumps(result, indent=2))
