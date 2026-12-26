# Release Checklist and Verification

Local review on 26 December 2026 for model version `2026.12.25.1`. AERFEC is a static application. The [hosting guide](HOSTING.md) explains the GitHub Pages project origin, reverse proxy and publication conditions. The checks described here can be run without access to the production domain, a licensed standard, a registry download or a GitHub deployment token.

## Reproduce the Verification Job

Run from the repository root with Node 24, npm, Python 3.12 and a Git checkout. The workflow pins dependency versions through the lockfile. On Linux the Playwright installer also needs the required browser system packages.

```sh
npm ci
npm run format:check
npm run data:check
npm test
npm run check:descent
npm run build
npx playwright install --with-deps chromium
npm run test:e2e
STATIC_MOUNT_PATH=/performance-calculator/ npm run test:e2e -- --grep 'identity|static hosting|Datasets|searches the full catalog|independent field elevations|cruise cell|payload preview|airframe flap positions|numeric drafts'
npm run check:public
```

Use `actionlint` to check edits to both workflow definitions locally. The browser suites bind to port 4173. Stop other preview servers on that port before running the tests. The normal Vite development server on 5173 can stay open. A production build is required before the browser checks because the test server serves only the contents of `dist/`.

## What Each Check Covers

| Check | Evidence and failure handling |
| --- | --- |
| Formatting | Prettier checks source, browser tests, report script, configuration and workflows. Run `npm run format` and inspect the resulting diff if a file is out of date. |
| Catalog | Python checks the required IDs, source links by identifier, 200 distinct ranked piston selections, the separate [top 50 piston twins](PISTON-TWINS.md) and the [coverage table](CATALOG_COVERAGE.md). It regenerates and compares the normalized model file, source register, data README and gaps report. A stale file fails the check even if the command has just rewritten it. |
| Numerical and data tests | The suite covers cruise and payload optimization, power and force balances, handbook interpolation, asymmetric performance, air data, propulsion, loading, scenario migration, trips, chart geometry, icing and probe parser behavior. The trip tests exercise every stock shaft-powered profile at 4,500 ft cruise and 500 ft arrival. The Envelope tests exercise all six schedules and five cruise points for each selection. |
| Descent report | The [audit](DESCENT_AUDIT.md) uses stock configurations at 8,000 ft and reports how many require extra drag at idle. It fails on a missing solution after the documented short-route retry, a power requirement above availability or a difference in the rounded output. Inspect any change to speed, fuel, power limits or distance before regenerating the table. |
| Build | TypeScript checks the application and Vite emits relative asset paths. The source index travels with the aircraft models. Opening Datasets loads a separate research chunk. The two planning workers have relative URLs and receive the current scenario at calculation time. Check all three requests when testing a reverse proxy. |
| Browser tests | Desktop and mobile Chromium checks run at the root and selected cases repeat at the project prefix. These exercise selection, loading, saved state, units, calculator transfers, chart inspection, themes, navigation, hash refresh, font and image requests. Mobile Chromium emulation does not cover native iOS Safari. |
| Public files | The checker requires the application entry point, logo, favicon and font license. It verifies relative HTML asset references and rejects unexpected output types, symlinks, PDF signatures and known private paths among tracked and unignored files. Review staged changes separately for credentials, personal information and licensed material. |

Catalog edits belong in the curated inputs and the model builder. For intentional changes run the following in order and inspect the generated differences before repeating verification.

```sh
npm run data:build
npm run data:register
npm run data:readme
python3 scripts/render_coverage.py
node scripts/descent_report.mjs
git diff --check
git status --short
```

The [calculation methods](../data/METHODS.md), [advanced analyses](ADVANCED_PERFORMANCE.md), [flight tools](FLIGHT_TOOLS.md) and [descent methods](DESCENT.md) explain what the results represent. A passing audit shows reproducibility and internal consistency. It cannot verify an individual airplane's rigging, installed engine maps, fuel system, drag configuration, loading records or operational procedures.

## Publication Boundary

The public repository contains application sources, aggregate fleet counts, data references, tests, reports and original site assets. The application never needs the raw registration database. The working plan, development roadmap, licensed PDF and draft paper stay outside version control and the Pages output. Git ignore rules do not erase earlier commits. Keep all private files outside the public asset directory, even while developing locally.

A push to `main` starts verification and publishes the checked artifact on success. A pull request or other branch runs verification only. The local checks cannot confirm GitHub environment approvals or actual deployment success. After publication, compare the workflow revision with the deployment revision and confirm that both the project URL and the reverse proxy serve the current hashed assets.
