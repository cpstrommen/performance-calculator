<p align="center">
  <img src="public/aerfec.png" alt="AERFEC" width="560" />
</p>

# AERFEC

**Aircraft Efficiency, Range, and Flight Envelope Calculator**

A web calculator for GA aircraft performance, engineering comparisons, and engine-swap exploration, using published aircraft performance as a baseline.

The local React/TypeScript application now calculates cruise speed, fuel flow, specific range, range/endurance, climb and mission profiles, weight and balance, replacement-assembly positions, and selected glide/turn calculations. It includes comparison snapshots, scenario JSON import/export, Aviation/Imperial/Metric displays, and a searchable source catalog.

The catalog contains **212 airframes, 114 engines and 29 propeller configurations**. The engine dropdown groups Opposed NA, Opposed Turbo, Electronic Ignition (Rotax et al), Turboprop and Other. The propeller dropdown offers configurations with a level-flight solution at the current conditions, with documented engine pairings first; this is a numerical filter, not a hardware compatibility check. Fixed/ground-adjustable pitch solves RPM, constant speed solves pitch at governor RPM, and variable pitch solves RPM at the selected blade angle.

The main chart plots TAS against **requested power from 20–100% rated**, with actual delivered power shown separately. RPM, pitch stops and altitude may limit delivery. A calculated speed above a known VNE is retained and marked Above VNE; a speed limit is no longer reported as “no solution.” The altitude plot uses the same selected controls and requested power.

The compact interface uses strommen.ch's palette, Geologica font, light/dark modes, the header image [public/aerfec.png](public/aerfec.png), with its full expansion as a subtitle, and a separate [favicon.ico](public/favicon.ico). Its source repository was read only. The footer links to strommen.ch. Experimental V-speed reference means and their samples are stored in [owner-speeds.json](data/owner-speeds.json); published structural limits are retained.

Weather comes from user-entered conditions and standard-atmosphere presets. Calculations run in the browser; no weather service or calculation backend is required.

The original ten cruise-calibrated profiles remain; RV-3 adds an eleventh cruise anchor and a tenth separate climb anchor. The additional 202 profiles, including RV-3, cover more Cessna, Piper, Van's, Mooney, Bonanza, Commander, Grumman, Champion, Maule, Kitfox, Sling, Sonex, RANS, Glasair, Lancair and Tecnam models. Their source-linked reference geometry, weights and tank configurations are in [airframe-extensions.json](data/airframe-extensions.json). Default drag coefficients and chord-based loading coordinates fill undigitized fields; they are model parameters, not extracted manufacturer CG envelopes. [The data table](data/README.md) records those methods.

Performance shows small Mach text beside TAS, using local atmospheric sound speed. It displays still-air cruise range from planning fuel after the selected time reserve. Weight and Balance closes the CG plot at maximum takeoff weight. CG and maximum-weight reference boundaries are informational; crossing them leaves calculations running and shows a compact warning on Weight and Balance.

All shaft-engine choices have condition-dependent power and fuel defaults. PT6 selection loads a 96-inch constant-speed reference, 65% requested power and output-shaft RPM defaults (2000 for A-27/A-34, 1900 for A-112), with a rating-derived torque ceiling. Climb scaling uses the stock engine/propeller reference and cannot exceed absorbed shaft energy. The original turbo references use sourced continuous-power critical altitudes; added suffixes retain explicit class defaults where maps remain undigitized; turbine curves use documented generic lapse/fuel methods, including the TP-R150 published 50% fuel point. Optional measured power/fuel inputs remain available. PBS TJ100 still requires a separate thrust model.

Aviation uses knots, nautical miles, °C, feet, pounds and US gallons. Imperial uses mph, statute miles, °F, feet, pounds and **US gallons**. Metric uses km/h, km, °C, metres, kilograms and litres. Scenario storage remains SI.

Run locally with Node 24 or 26:

```sh
npm ci
npm run dev
```

Open **http://127.0.0.1:5173/**. The app starts with a clearly identified reference/example loading. Enter the actual airplane's empty weight and CG for an aircraft-specific loading calculation.

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run format:check
```

The default static asset base is `./`. One `dist/` artifact works at a GitHub Pages project URL and at `https://aerfec.strommen.ch/` behind your reverse proxy. A manual Pages workflow is prepared. See [hosting and proxy setup](docs/HOSTING.md) for publication steps, upstream path/Host settings and project-prefix tests. No deployment, DNS or proxy changes have been made.

**[Read PLAN.md](PLAN.md)** for the functionality, calculation methods, architecture, implementation milestones, and complete data acquisition checklist.

**[Browse the data research tables](data/README.md)** for catalog coverage, published values, multi-value tables and curves, source links, calculations, and remaining gaps. The underlying [research register](data/catalog.json) keeps this first acquisition pass reproducible; it is not yet a complete calculator dataset.

Read **[calculation methods and limits](data/METHODS.md)** and **[gap treatments and remaining evidence](data/GAPS.md)**. Published data, fitted estimates, user inputs, and unsupported calculations remain distinct. No aircraft weighing records, compatibility findings, spin characteristics or flutter margins are invented.

Propeller geometry/control defaults are in [data/propellers.json](data/propellers.json). Their blade-element curves are calculated from generic section geometry, not measured manufacturer maps; details and validation limits are in METHODS.md. Scenario schema 2 preserves these controls and migrates exports from model `2026.12.12.2` / schema 1 and `2026.12.12.3`, `.4` and `.5` / schema 2.

Normalized application profiles are in [data/models.json](data/models.json), built with `python3 scripts/build_models.py`. After rebuilding models, run `npm run data:register` to refresh normalized-default provenance, then `npm run data:readme` to regenerate the tables and gap report.

The intended public URL is `https://aerfec.strommen.ch/`, served through your reverse proxy from GitHub Pages.

Calculation methods are documented in [data/METHODS.md](data/METHODS.md), with numerical reference checks in the Data Library. The current C172S high-altitude climb checks underpredict published values by 13–16%; this remains a model limitation. The separate methods paper is an unpublished local draft and is excluded from this repository.


The [catalog coverage report](docs/CATALOG_COVERAGE.md) lists every named requested selectable reference and the remaining research-only scope. Aircraft and engine selectors are searchable. The IO-360-A1A RAJAY option uses SE32WE / SA1411WE continuous operating bands; broader references retain source-linked class defaults. Tecnam twins sum thrust, shaft power and fuel across both engines, with per-engine RPM/pitch and optional power/fuel controls.

[Deployment review](docs/DEPLOYMENT_REVIEW.md) records the verification results and remaining publication setup. Push/PR checks and the manual Pages workflow share clean-install, formatting, reproducibility, numerical, build and browser checks. The methods paper remains a **draft awaiting owner review before publication**.
