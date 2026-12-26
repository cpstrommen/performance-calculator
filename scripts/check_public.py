"""Check the Pages artifact and public Git paths without reading private documents."""
from pathlib import Path
import subprocess
import re

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
required = ['.nojekyll', 'index.html', 'aerfec.png', 'favicon.ico', 'fonts/OFL.txt']
for name in required:
    if not (DIST / name).is_file():
        raise SystemExit(f'Missing public asset: {name}')
for path in DIST.rglob('*'):
    if path.is_symlink():
        raise SystemExit(f'Symlink in Pages build: {path}')
    if path.is_dir():
        continue
    name = path.relative_to(DIST).as_posix()
    if name not in required and not re.fullmatch(r'(?:fonts|assets)/[\w.-]+\.(?:ttf|woff2?|js|css|png|ico)', name):
        raise SystemExit(f'Unexpected file in Pages build: {name}')
    if path.read_bytes()[:5] == b'%PDF-':
        raise SystemExit(f'Unexpected PDF in Pages build: {name}')

html = (DIST / 'index.html').read_text()
for url in re.findall(r'(?:src|href)="([^"]+)"', html):
    if url.startswith('https://'):
        continue
    if not url.startswith('./') or '..' in url or not (DIST / url).is_file():
        raise SystemExit(f'Broken or non-relative asset: {url}')
# Include untracked candidates during local review so a missing ignore rule
# fails before staging. CI checks the same paths in the clean checkout.
paths = subprocess.check_output(
    ['git', 'ls-files', '--cached', '--others', '--exclude-standard', '-z'], cwd=ROOT,
).decode().split('\0')
for name in paths:
    if not name:
        continue
    lower = name.casefold()
    if (lower.startswith(('docs/paper/', 'private-references/', 'output/pdf/', 'tmp/pdfs/'))
            or lower in ('scripts/build_paper.py', 'scripts/paper_data.ts')
            or Path(lower).name in ('plan.md', 'roadmap.md')
            or ('as5562' in lower and lower.endswith('.pdf'))):
        raise SystemExit(f'Private file in public Git paths: {name}')
print('Pages asset, project path and private-file checks passed.')
