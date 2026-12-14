# Deployment preparation review

Reviewed 12 December 2026; public-commit preparation updated 13 December 2026. The application builds as a static site and passes local verification. Publication is still pending repository/hosting setup and the owner's content review.

| Area | Result |
| --- | --- |
| Catalog options | 212 aircraft references, 114 engines and 29 propellers. Every named option in the finite requirements manifest is present. [Coverage and scope](CATALOG_COVERAGE.md). |
| Calculations | 415 numerical/data tests pass, including each shaft-engine/default aircraft, RAJAY continuous limits, symmetric twins, loading behavior and scenario migration. |
| Browser workflows | 50 desktop/mobile tests pass. Every aircraft and shaft-engine option is exercised, with SubSonex/TJ100 explicitly research-only. Mach, selectors, import/export, charts, loading and trips are covered. |
| Clean installation | `npm ci` and the production TypeScript/Vite build pass locally with the locked dependencies. Local Node is 26; the prepared GitHub workflow uses Node 24. |
| Dependencies | `npm audit` reports zero known vulnerabilities across production and development dependencies at review time. |
| Generated data | `npm run data:check` verifies required IDs, source references and reproducibility of models, register, tables and coverage report. |
| Static hosting | The same relative-base artifact passes root and `/performance-calculator/` checks, including assets, fonts, hash refresh and new features. No API server or route fallback is needed. |
| CI and publishing | Push/PR checks and manual Pages publication share the verification workflow. Publishing uploads only `dist/`; the deploy job has Pages/OIDC permissions while build checks have read-only repository permissions. |
| Draft paper | LaTeX/PDF, generated files and paper-only helper scripts are excluded from Git as well as the Pages artifact. Publication remains subject to owner review. |
| Assets | Supplied logo/favicon remain intact; Geologica includes its OFL license. The strommen.github.io reference repository remains read only. |

The expanded catalog preserves explicit class/reference defaults where variant/serial data has not been extracted; option coverage is not complete manufacturer-map validation. The eleven cruise anchors and ten climb anchors remain distinct. RV-15/RV-12M production details, historical prototypes, jet thrust and asymmetric twin calculations have the scope stated in the coverage report and METHODS.md.

The production app chunk is approximately 2.47 MB uncompressed / 150 kB gzip, largely bundled model/research data; React is about 218 kB / 68 kB gzip. Vite's large-chunk advisory remains nonblocking. The browser tests exercise the current build on desktop and mobile. Splitting the research catalog is a future size improvement, not a prerequisite for serving this static artifact.

## Remaining publication steps

1. The application, data, assets, public docs and workflow files are included in the public-ready commit; the draft paper and paper-only tooling remain local. Push that commit to the intended repository.
2. Configure the intended GitHub repository/remote. No Git remote is configured in this checkout. Enable Pages with GitHub Actions and review the `github-pages` environment/branch rules.
3. Add the owner-planned top-of-page disclaimer and review the draft paper before publishing it. The paper is not included in the app artifact.
4. Configure the existing reverse proxy for the actual `ACCOUNT.github.io/REPOSITORY/` origin and verify the public domain, TLS and asset paths after deployment. [Hosting instructions](HOSTING.md).
5. Run the manual **Publish GitHub Pages** workflow when ready. No repository, Pages, DNS or proxy changes were applied during this local review.

Local checks do not verify GitHub account settings or the actual reverse proxy. The macOS clean install reports an optional `fsevents` install-script advisory; the build and browser checks succeed, and the Linux workflow does not use that optional macOS dependency.
