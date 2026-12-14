"""Generate the human-readable counterpart of the requested catalog manifest."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'docs/CATALOG_COVERAGE.md'


def render():
    m = json.loads((ROOT / 'data/models.json').read_text())
    req = json.loads((ROOT / 'data/catalog-requirements.json').read_text())
    props = json.loads((ROOT / 'data/propellers.json').read_text())
    names = {a['id']: a['name'] for a in m['aircraft']}
    lines = ['# Requested catalog coverage', '',
             f"Reviewed 12 December 2026: **{len(names)} aircraft references, {len(m['engines'])} engines, {len(props)} propellers**.", '',
             'The finite [requirements manifest](../data/catalog-requirements.json) covers the named production/kit models and variants in PLAN.md and the research coverage list. `npm run data:check` fails if a named option disappears. This is model-option coverage, not a claim that every serial, STC, tank choice or operating map has been digitized.', '',
             '| Family | Count | Selectable reference configurations |', '| --- | ---: | --- |']
    for group, ids in sorted(req['aircraft'].items()):
        lines.append(f"| {group} | {len(ids)} | "+'; '.join(names[id].replace('|','/') for id in ids)+' |')
    lines += ['', '## Engines', '',
              'The engine manifest checks every requested existing engine, the added standard installation suffixes, AeroVee Turbo/Titan/legacy Rotax/Porsche references, and the IO-360-A1A RAJAY conversion. Ratings and controls are per engine; twins sum power, thrust and fuel across two identical operating engines.', '']
    lines += [f"- {e['name']} (`{e['id']}`)" for e in sorted(m['engines'], key=lambda x:x['name'])]
    lines += ['', '## Data basis and remaining scope', '',
              'The eleven original/RV-3 cruise anchors and ten climb anchors remain distinct from the broader nominal comparison profiles. Added geometry, weights, tanks and engines are scoped reference/class configurations. Per-field calculated rows retain their basis in [the data table](../data/README.md); empty CG and undigitized loading coordinates use the documented chord model. No new aircraft weighing record, approved loading envelope or measured engine map is implied.', '',
              'RV-15 production geometry/performance remains incomplete in the manufacturer page; its 60-gallon tank and IO-390 reference are sourced, while its geometry/weight use explicit class defaults. RV-12M uses the RV-12iS baseline pending scoped factory specifications. Historical RV-1/RV-2/RV-5 prototypes remain archive/research entries. SubSonex/TJ100 is selectable for research and loading; a jet thrust solver remains unavailable. Twins currently support symmetric operation only.', '',
              'The RAJAY option uses engine STC SE32WE and the M20E/F SA1411WE AFM supplement. The 200-hp base rating is separate from the continuous 27/25-inHg, 2500-RPM bands. Shaft power in those bands is a declared MAP×RPM calculation; STC availability or approval for a new installation is not inferred.', '',
              'Regenerate this report with `python3 scripts/render_coverage.py` after changing the manifest or model data.', '']
    return '\n'.join(lines)


if __name__ == '__main__':
    content = render()
    if '--check' in sys.argv:
        if not OUTPUT.exists() or OUTPUT.read_text() != content:
            raise SystemExit('Catalog coverage report is stale: run python3 scripts/render_coverage.py')
    else:
        OUTPUT.parent.mkdir(parents=True, exist_ok=True)
        OUTPUT.write_text(content)
