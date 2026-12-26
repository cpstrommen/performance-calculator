"""Verify requested catalog coverage and deterministic generated data; standard library only."""
import hashlib
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def read(name):
    return json.loads((ROOT / 'data' / name).read_text())


def main():
    manifest, models = read('catalog-requirements.json'), read('models.json')
    air_ids = {a['id'] for a in models['aircraft']}
    engine_ids = {e['id'] for e in models['engines']}
    required = {id for ids in manifest['aircraft'].values() for id in ids}
    missing = sorted(required - air_ids) + sorted(set(manifest['engines']) - engine_ids)
    if missing:
        raise SystemExit('Missing requested catalog options: ' + ', '.join(missing))
    fleet = read('piston-fleet.json')['ranking']
    piston = {e['id'] for e in models['engines'] if e['kind'] in ('na', 'turbo')}
    eligible = {a['id'] for a in models['aircraft'] if a['engineId'] in piston}
    if (len(fleet) != 200 or len({r['model'] for r in fleet}) != 200
            or len({r['id'] for r in fleet}) != 200
            or any(r['id'] not in eligible & required or r['count'] <= 0 for r in fleet)
            or sorted(fleet, key=lambda r: (-r['count'], r['model'])) != fleet):
        raise SystemExit('Expected 200 unique ranked piston models with selectable aircraft.')
    from rank_pistons import twin_report
    twins = read('piston-twins.json')['ranking']
    ranks = [(row['model'], row['count']) for row in twins]
    if (len(twins) != 50 or len({r['model'] for r in twins}) != 50
            or any(r['id'] not in eligible & required or r['count'] <= 0 for r in twins)
            or sorted(ranks, key=lambda x: (-x[1], x[0])) != ranks
            or twin_report(ranks, read('piston-fleet.json')) != (ROOT / 'docs/PISTON-TWINS.md').read_text()):
        raise SystemExit('Check piston twin ranking, mappings and coverage report.')
    catalog = read('catalog.json')
    sources = set(catalog['sources'])
    for item in models['aircraft'] + models['engines'] + read('propellers.json'):
        if not item['sources'] or set(item['sources']) - sources:
            raise SystemExit(f"Invalid source references: {item['id']}")
    # CI checks content hashes rather than git diff, so this also works before the first commit.
    paths = ['data/models.json', 'data/catalog.json', 'data/README.md', 'data/GAPS.md']
    digest = lambda p: hashlib.sha256((ROOT / p).read_bytes()).hexdigest()
    before = {p: digest(p) for p in paths}
    for script in ['build_models.py', 'register_extensions.py', 'render_data_readme.py']:
        subprocess.run([sys.executable, str(ROOT / 'scripts' / script)], cwd=ROOT, check=True)
    changed = [p for p in paths if digest(p) != before[p]]
    if changed:
        raise SystemExit('Generated data was stale; regenerate and include: ' + ', '.join(changed))
    subprocess.run([sys.executable, str(ROOT / 'scripts/render_coverage.py'), '--check'], cwd=ROOT, check=True)
    print(f'Catalog coverage passed: {len(air_ids)} aircraft, {len(engine_ids)} engines; generated data is current.')


if __name__ == '__main__':
    main()
