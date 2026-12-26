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


# Keep the published combined fleet unchanged. Review extra aliases separately
# for the twin subset before applying the cutoff. Distinct suffixes retain ranks.
def twin_key(make, model):
    make = {
        'BEECHCRAFT CORP': 'BEECH',
        'DIAMOND AIRCRAFT INDUSTRIES GM': 'DIAMOND',
        'NEW PIPER AIRCRAFT INC': 'PIPER',
        'PIPER AIRCRAFT CORPORATION': 'PIPER',
        'COSTRUZIONI AERONAUTICHE TECNA': 'TECNAM',
    }.get(make, make)
    label = key(make, model)
    return {
        'BEECH 95-B55': 'BEECH 95-B55 (T42A)',
        'BEECH B-55': 'BEECH 95-B55 (T42A)',
        'SMITH AEROSTAR 601P': 'PIPER AEROSTAR 601P',
        'PIPER PA-60-601P': 'PIPER AEROSTAR 601P',
        'PIPER PA-23-250 (6PCLM)': 'PIPER PA-23-250',
    }.get(label, label)


def ranking(path, twins=False):
    counts = collections.Counter()
    with sqlite3.connect(path.resolve().as_uri()+'?mode=ro', uri=True) as db:
        for make, model, n in db.execute("""
            SELECT m.mfr, m.model, count(*) FROM aircraft a
            JOIN model m ON m.code=a.model_code
            JOIN engine e ON e.code=a.engine_code
            WHERE m.kind IN ('4','5') AND m.engines IN (1,2) AND (? = 0 OR m.engines = 2)
              AND e.kind IN ('1','7','8')
            GROUP BY m.mfr, m.model""", (int(twins),)):
            counts[twin_key(make, model) if twins else key(make, model)] += n
    return sorted(counts.items(), key=lambda pair: (-pair[1], pair[0]))[:50 if twins else 200]


def twin_report(result, fleet):
    twins = json.loads((ROOT / 'data' / 'piston-twins.json').read_text())
    if any(twins[k] != fleet[k] for k in ('date', 'snapshot', 'sqliteSha256')):
        raise SystemExit('Unexpected twin registration snapshot.')
    if result != [(r['model'], r['count']) for r in twins['ranking']]:
        raise SystemExit('Twin ranking differs from the source.')
    mapping = {row['model']: row['id'] for row in twins['ranking']}
    catalog = json.loads((ROOT / 'data' / 'models.json').read_text())
    ids = {a['id'] for a in catalog['aircraft'] if a.get('engineCount') == 2}
    rows = [(model, n, mapping.get(model)) for model, n in result]
    matched = [airframe for _, _, airframe in rows if airframe]
    if len(set(matched)) != len(matched) or not set(matched) <= ids:
        raise SystemExit('Check duplicate or unknown twin mappings.')
    report = f"""# Piston Twin Coverage

**{len(matched)} of {len(rows)} ranked models selectable.** See the [aggregate ranking](../data/piston-twins.json).
An ID indicates a two-engine configuration in the shared scenario catalog.
One-engine-inoperative data requires a separate review for each model.

The [US registration snapshot]({fleet['snapshot']}) dated {fleet['date']} is the same
release used by the [combined top 200](../data/piston-fleet.json). Counts reflect
registrations, irrespective of operational status. The ranking uses the joined
[FAA aircraft, model and engine records](https://registry.faa.gov/database/ardata.pdf),
restricting the model to two-engine fixed-wing aircraft and the registered engine
to reciprocating, two-cycle or four-cycle codes. Conversions follow the recorded
engine. A registration with a missing join drops out of the count.

The [ranking script](../scripts/rank_pistons.py) consolidates manufacturer and
model spellings before ranking. It combines the B-55, 95-B55 and T42A labels,
the PA-23-250 seating suffix and the Smith and Piper 601P records. It keeps
separately designated variants such as the 58, 58P, 58TC and G58 distinct.
Ties use alphabetical order. The combined ranking retains its original aliases.
The target is 50 distinct ranked models in total. Multiple engine options for
the same model count once.

Run `python3 scripts/rank_pistons.py /path/to/aircraft.sqlite --twins --check`
with the pinned database to verify the checksum, ranks, counts and IDs. Omit
`--check` to print the generated report. Keep the raw registry outside the project.

| Rank | Model | Registrations | Scenario ID |
| ---: | --- | ---: | --- |
"""
    for rank, (model, n, airframe) in enumerate(rows, 1):
        status = f'`{airframe}`' if airframe else 'Missing'
        report += f'| {rank} | {model} | {n} | {status} |\n'
    return report


if __name__ == '__main__':
    database = Path(sys.argv[1])
    twins = '--twins' in sys.argv
    result = ranking(database, twins)
    saved = json.loads(FILE.read_text())
    if '--check' in sys.argv or twins:
        with database.open('rb') as db:
            digest = hashlib.sha256()
            for block in iter(lambda: db.read(1024 * 1024), b''):
                digest.update(block)
        if digest.hexdigest() != saved['sqliteSha256']:
            raise SystemExit('Unexpected database release or checksum.')
    if twins:
        report = twin_report(result, saved)
        if '--check' not in sys.argv:
            print(report, end='')
        elif (ROOT / 'docs' / 'PISTON-TWINS.md').read_text() != report:
            raise SystemExit('Twin report is stale.')
    elif '--check' in sys.argv:
        if result != [(row['model'], row['count']) for row in saved['ranking']]:
            raise SystemExit('Fleet ranks or counts differ from the recorded release.')
    else:
        print(json.dumps(result, indent=2))
