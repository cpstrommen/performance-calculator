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
    fleet = json.loads((ROOT / 'data/piston-fleet.json').read_text())
    lines = ['# Requested catalog coverage', '',
             f"Reviewed 25 December 2026: **{len(names)} aircraft references, {len(m['engines'])} engines, {len(props)} propellers**.", '',
             'The finite [requirements manifest](../data/catalog-requirements.json) covers the named production/kit models and variants in the performance selector. `npm run data:check` fails if a named option disappears. This is model-option coverage, not a claim that every serial, STC, tank choice or operating map has been digitized.', '',
             'The [top 50 piston twins](PISTON-TWINS.md) have separate coverage checks against the same registry snapshot.', '',
             '| Family | Count | Selectable reference configurations |', '| --- | ---: | --- |']
    for group, ids in sorted(req['aircraft'].items()):
        lines.append(f"| {group} | {len(ids)} | "+'; '.join(names[id].replace('|','/') for id in ids)+' |')
    lines += ['', '## Most Registered Piston Aircraft', '',
              f"These 200 model designations account for {sum(r['count'] for r in fleet['ranking']):,} U.S. registrations in the [Downwind snapshot]({fleet['snapshot']}) dated {fleet['date']}. The [FAA registry](https://www.faa.gov/licenses_certificates/aircraft_certification/aircraft_registry/releasable_aircraft_download/index.cfm) is a proxy for general aviation prevalence. It includes commercial registrations, inactive aircraft and other uses. It does not measure flight hours, active GA use or the worldwide fleet.", '',
              'The [ranking script](../scripts/rank_pistons.py) joins registrations to model and engine codes. It keeps fixed-wing single and twin aircraft (model types 4 and 5) with reciprocating, two-cycle or four-cycle engines (codes 1, 7 and 8). Records without matching engine or model data drop out. See the [FAA file layout](https://registry.faa.gov/database/ardata.pdf). The script combines listed successor manufacturers and RV builder spellings, keeps variant suffixes separate and breaks count ties alphabetically. Other builder spellings and conversions can affect rank.', '',
              'Each row links a distinct selectable profile to a registration label. For generic designations such as PA-24, the selected profile represents one configuration. Family values, nearest engine ratings, drag, station arms and propeller choices can differ from a particular installation. Check the profile sources and notes in Datasets before comparing variants.', '',
              'To reproduce, decompress the pinned aircraft.sqlite.lzfse snapshot outside this repository and run `python3 scripts/rank_pistons.py /path/to/aircraft.sqlite --check`. This compares the SHA-256 of the uncompressed database and all counts against [the aggregate manifest](../data/piston-fleet.json). CI checks the offline ranking, engine class, report and selection coverage without downloading registration records.', '',
              '| Rank | Registry designation | Registrations | Performance profile | ID |', '| ---: | --- | ---: | --- | --- |']
    for rank, row in enumerate(fleet['ranking'], 1):
        lines.append(f"| {rank} | {row['model']} | {row['count']:,} | {names[row['id']]} | `{row['id']}` |")
    lines += ['', '## Engines' , '',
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
