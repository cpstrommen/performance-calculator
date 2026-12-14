# AERFEC: functionality and implementation plan

This is the working specification for the calculator described in [README.md](README.md). It consolidates the project requirements, modeling approach, data research, and implementation sequence. A first local React/TypeScript calculator is now implemented; the sections below retain the broader target functionality, not a claim that every planned model or variant is complete.

The [data research README](data/README.md) records the catalog-wide acquisition pass dated December 12, 2026: published values, located tables/curves, calculated examples, unresolved source conflicts, and missing inputs. [catalog.json](data/catalog.json) is the underlying research register; it must be converted into validated variant/installation records before calculations use it.

Current implementation: 212 aircraft profiles (eleven cruise-calibrated), 114 engine reference choices, 29 propeller configurations, manual atmosphere, cruise/range/endurance estimates, an independently calibrated effective climb-power model, mission fuel/weight/CG integration, loading envelopes, engine-position calculations, scenario persistence/comparisons, and a searchable research catalog. [METHODS.md](data/METHODS.md) specifies the implemented equations and approximations. [GAPS.md](data/GAPS.md) identifies what was sourced, estimated, made a required input, or left unsupported pending evidence. Aircraft-specific records and complete catalog-wide operating maps are still open.

## 1. Goals and priorities

Build a browser-based calculator for engineering comparisons and engine-swap exploration, with published aircraft performance as the baseline.

- Compare complete engine/propeller/airframe installations under the same loading and atmospheric conditions.
- Estimate cruise, climb, descent, range, endurance, and related flight performance.
- Explore engine placement and the resulting aircraft weight and balance.
- Show useful plots and rough predictions for the flight-test quantities the available model can support.
- Report GPH and NM/gal, with explicit fuel-volume units and optional metric equivalents. Cost calculations and a sensitivity-analysis feature are out of scope.
- Gather data across every requested aircraft family wherever information is available. Use a few Van's models, Mooney M20C/M20E, and a common Cessna as validation anchors while collection proceeds across the full catalog.
- Develop and test extensively locally. Defer deployment, infrastructure provisioning, DNS, Tailscale, and reverse-proxy configuration.

Initial validation candidates are RV-7/7A, RV-10, RV-14/14A, M20C, M20E, and the Cessna 172 family. Exact year/serial and installation applicability must come from the selected source documents. These examples do not limit data collection or the intended catalog.

## 2. Aircraft and propulsion catalog

### Engines

- Continental O-200, IO-360, TSIO-360, IO-520, TSIO-520, TSIO-550, and related common models.
- Lycoming O-235, O-320, O-360, IO-360, and related common models.
- Rotax 912, 914, 915, and 916 variants.
- Other commonly used experimental engines.
- Pratt & Whitney Canada PT6 variants.
- Turbotech TP-R150.
- PBS TJ100.

Identify engines by manufacturer and full model suffix. Piston and turboprop engines use shaft-power/fuel-flow models connected to a propeller; turbojets use thrust/fuel-flow models. Keep all propeller choices selectable for exploration. PBS TJ100 propulsion calculations require a separate thrust model and remain unavailable.

### Propellers

Show a long, searchable list based on the selected engine and airframe. Include fixed-pitch, ground-adjustable, constant-speed, and variable-pitch options with exact hub/blade models, diameter, pitch, blade count, and governor applicability.

Preserve the goal of ranking common combinations by popularity where a defensible source exists. Until then, order by documented applicability, installation evidence, and data completeness, and identify the ranking basis. Allow mathematically feasible engine/propeller pairings. Filter only by whether the current condition has a solved level-flight point; hardware compatibility is not a filter. Use documented application and installation evidence for sorting; do not imply measured popularity or use compatibility to disable choices. Keep source/method detail in technical records.

Store compatibility details such as flange, rotation, power/torque, ignition/compression dependencies, and restricted RPM/manifold-pressure ranges; engine horsepower alone does not establish compatibility. See [Hartzell's compatibility manual](https://hartzellprop.com/EXP-AIRCRAFT/Man-193-Vol-01.pdf).

### Airframes

- Cessna 150/152, 170/172, 180/182/185, 206/210, and 177/177RG.
- Piper PA-28, PA-32, PA-18 Super Cub, and PA-46.
- All Van's airframes and applicable tailwheel/nosewheel variants.
- Mooney short-, mid-, and long-body models, including M20C, M20E, and M20F.
- Beechcraft Bonanza 33/35/36.
- Champion/Bellanca 7EC, 7ECA, 7GCBC, and 8KCAB.
- Rockwell Commander 112/114.
- Lancair variants.
- Glasair variants.
- Kitfox variants.
- Grumman/American General models, including Tiger and Cheetah.
- Maule variants.
- RANS variants.
- Sling variants.
- Sonex variants.
- Tecnam variants.

Related aircraft may share sourced geometry, but retain separate variant-specific engines, equipment, fuel options, loading, limitations, and performance. Research the actual differences between related Commander, Grumman, Mooney, and other variants rather than assuming identical behavior.

Preserve engine count and per-engine versus aircraft-total power, thrust, fuel flow, mass, and installation positions. The Tecnam catalog includes twins; symmetric twin accounting now sums thrust, shaft power and fuel while retaining per-engine controls. Asymmetric operation remains unsupported.

## 3. Frontend functionality

Organize the application around a shared aircraft scenario and four main views: Performance, Mission/Profile, Engine Swap & Weight and Balance, and Flight-Test Estimates. Keep changing the airframe, installation, weather, or loading consistent across every view.

Use searchable dropdowns for discrete options and numeric inputs for continuous values. Display only controls that apply to the selected configuration.

| Input group | Selections and inputs |
| --- | --- |
| Aircraft | Model/variant, model year/serial applicability, documented modifications, saved profile |
| Installation | Original configuration, documented conversion, hypothetical engine/propeller combination, component weights and positions |
| Engine | Full model suffix, aspiration, gearbox, ignition, compression ratio, induction/cooling options where supported |
| Propeller | Hub/blade model, fixed/ground-adjustable/constant-speed/variable-pitch type, diameter, pitch, blade count, governor setting |
| Operating controls | Throttle/manifold pressure, RPM, target power, supported mixture schedules; FADEC/turbine controls as applicable |
| Airframe configuration | Actual flap detents, gear, cowl flaps, direct/ram-air inlet such as applicable Mooney installations, alternate air, speed brakes |
| Modifications | Fairings, floats, skis, and documented lift/drag modifications |
| Loading | Empty weight/moment, occupants, seat adjustment, baggage, equipment, ballast, fuel by tank |
| Fuel system | Fuel type, standard/long-range/auxiliary tank options, usable quantity, tank-use sequence, density override |
| Atmosphere | User-entered elevation, altimeter setting, temperature, optional dew point, lapse rate or vertical profile, and optional winds aloft |
| Mission | Distance/course, departure/destination elevation, altitude bounds, climb/descent schedule, reserve fuel/time and alternate allowances |
| Optimization | Fast cruise, moderate cruise target, maximum range, maximum endurance, requested power/altitude, propeller/mixture optimization |
| Presentation | Aviation/Imperial/Metric units, IAS/CAS/TAS, still-air/wind-adjusted results, side-by-side scenarios |

Default to the selected airframe's documented standard installation and tank option. Use standard usable capacity for a clearly labeled full-fuel example, and let the user enter actual fuel. Representative empty weights are examples; aircraft-specific empty weight and moment override them.

Mixture inputs should refer to supported fuel flow or operating schedules such as full rich, best power, best economy, or rich-/lean-of-peak operation. A generic knob percentage is insufficient to define mixture across engines. Fixed-pitch installations must not expose independently selectable throttle, RPM, and shaft power as if all three were free controls.

Save scenarios locally and allow versioned JSON export/import so results can be reproduced. Include the selected data/model versions, inputs, overrides, and estimation assumptions.

## 4. Calculation pipeline and inner workings

### 4.1 Scenario resolution and data availability

Resolve exact variant records, installation components, configuration, loading, atmosphere, and user overrides into one calculation scenario. Preserve the source of every override without modifying the reference aircraft dataset.

Each calculation declares its required inputs. A partially populated aircraft can provide weight and balance or published performance while another calculation remains unavailable. Return results with units, source/model references, estimated or published status, operating-domain information, and reasons for unsupported or infeasible results.

### 4.2 Atmosphere

Use user-entered weather, with standard atmosphere/ISA deviation presets. Automatic weather fetching, METAR integration, and location lookup are deferred.

- Manual mode accepts field elevation, altimeter setting, temperature, optional dew point, and lapse rate, standard by default.
- Convert altimeter setting and elevation appropriately; do not confuse altimeter setting with measured station pressure.
- Project an estimated vertical atmosphere from the entered surface conditions and lapse rate. Allow an optional user-entered temperature/wind profile aloft.
- Calculate pressure, temperature, density, speed of sound, pressure altitude, and density altitude consistently with the selected profile.
- Keep entered conditions with the saved scenario; all initial calculations work without a weather service.

### 4.3 Engine and propeller

Interpolate applicable engine maps using altitude/pressure, inlet temperature, RPM, manifold pressure or equivalent control, and mixture. Respect aspiration, turbo critical altitude, continuous/takeoff ratings, and supported operating combinations. Do not assume one density-ratio power correction or one fuel-consumption factor fits every engine.

For propellers, use thrust/power coefficient maps or an explicitly documented estimated model:

~~~text
J = V / (n × D)
T = CT × rho × n² × D⁴
P_absorbed = CP × rho × n³ × D⁵
~~~

Here V is freestream true airspeed, n is propeller revolutions per second, D is diameter, and rho is air density. Coefficients depend on the applicable advance ratio, blade angle, and other supported map dimensions. Keep shaft-power reference points and gearbox/accessory losses consistent. See [MIT's propeller performance material](https://web.mit.edu/course/16/16.unified/www/FALL/thermodynamics/notes/node86.html).

Solve fixed-pitch RPM from engine torque and propeller absorption. For constant-speed installations, solve pitch within governor/pitch bounds at the selected RPM. Static thrust requires a supported static model; do not evaluate thrust as efficiency × power / airspeed at zero speed.

For jets, use thrust and thrust-specific fuel consumption versus the supported throttle, altitude, temperature, and airspeed inputs.

### 4.4 Airframe and steady flight

Start with published performance and a calibrated low-order aerodynamic model. A basic drag polar can represent parasite and induced drag, with configuration-specific coefficients and documented assumptions. Add trim, cooling, induction, and installation effects only to the extent supported by data.

Iteratively solve engine, propeller, and airframe equilibrium because thrust depends on airspeed and attainable speed depends on thrust and drag. Find solutions within the supported speed range and report infeasible settings explicitly. Keep numerical convergence error separate from aerodynamic uncertainty.

Use the normal higher-speed cruise solution when multiple level-flight equilibria exist, and identify other modeled branches in the envelope view. Do not silently extrapolate maps or discard stall, governor, configuration, or operating limits.

One cruise point cannot uniquely determine both propeller efficiency and airframe drag. Record the assumptions and independent reference points used to fit the model.

Calculate speed, engine power/thrust, RPM, propeller efficiency, GPH, NM/gal, and endurance. Convert between IAS/CAS/TAS only to the degree supported by the aircraft calibration; label approximations.

### 4.5 Climb, descent, and service ceiling

Use excess useful propulsive power to estimate quasi-steady climb rate; do not use engine shaft power directly as useful propulsive power. Select supported airspeeds/configurations and account for descent power, idle/propeller drag, and the model's flight-path-angle assumptions.

- Estimate Vy from maximum rate of climb and Vx from maximum climb angle.
- Calculate time, distance, fuel, weight, and CG along a climb/descent profile.
- Plot altitude versus elapsed time with selected speed, reference V-speeds, power, and fuel information. Offer altitude-versus-distance as another view.
- Support user-selected climb/descent schedules and a modeled best-rate schedule.
- Simulate a service-ceiling specification test climb, including optional altitude steps, reference loading/atmosphere, and a visible climb-rate criterion.
- Use 100 ft/min for the E-AB piston service-ceiling reference preset described in [FAA AC 90-89C, section 7.2](https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC_90-89C.pdf#page=94). Make the criterion explicit and configurable for other cases.
- Keep a fixed-reference-weight specification curve separate from a simulated flight whose weight changes with fuel burn.
- Stop at applicable model/operating limits, exhausted usable fuel, or a configured simulation bound. Report a reached bound separately from an identified ceiling.

### 4.6 Cruise, range, endurance, and missions

- **Fast cruise:** maximize attainable cruise speed within continuous limits.
- **Moderate cruise:** satisfy an editable speed target or fuel-flow budget.
- **Efficiency cruise:** maximize distance per unit fuel.
- **Maximum endurance:** maximize time airborne, a separate objective from maximum range.

Optimize altitude, operating settings, mixture, and propeller operating point only over supported and achievable combinations. Distinguish choosing a propeller model from optimizing the RPM/pitch of the selected propeller. Report the search range and the best modeled candidate.

A complete mission integrates taxi, climb, cruise, descent, and arrival, updating fuel, weight, and CG. Compare candidate cruise altitudes using the whole trip, including climb fuel/time and winds. Show when climbing higher pays off for a given trip length.

Provide still-air and wind-adjusted range, endurance, glide, and mission results. Keep usable fuel, planned consumption, alternate/holding allowances, and final reserves separate. Reserve policies must be editable and identify any jurisdiction-specific rule before labeling a result as an IFR/VFR preset.

### 4.7 Performance envelope, glide, runway, and propeller selection

- Plot altitude on the Y-axis and speed on the X-axis, with selectable airspeed basis.
- Overlay modeled stall/attainable-flight boundaries, climb capability, and published configuration/airspeed/altitude limits. Preserve each limit's IAS/CAS/TAS basis; do not derive structural or flutter limits from available engine power.
- Calculate best glide, minimum sink, glide ratio, time aloft, and wind-adjusted distance for supported propeller states.
- Initially use applicable published takeoff/landing charts, including their stated weight, atmosphere, runway, wind, and obstacle conditions.
- Treat changed-installation takeoff/landing estimates as a separate model requiring static thrust, low-speed aerodynamics, ground effect, rolling/braking, and transition assumptions.
- Compare candidate propellers for the selected airframe/engine and objective. Show speed, climb, fuel efficiency, static performance, clearance, weight, and data/compatibility status. Define the objective before recommending a best modeled propeller.

## 5. Engine swap, loading, and weight and balance

### Engine positioning

Remove the weights and moments of all replaced components and add the full proposed installation, including engine, propeller, spinner, mount, exhaust, induction, cooling, fluids, and electrical equipment.

The default objective is to preserve the baseline aircraft's empty CG; also allow a user-selected target CG or a specified engine location. Preserving the old engine's moment alone does not preserve aircraft CG when total weight changes. CG is total moment divided by total weight; see the [FAA weight and balance chapter](https://www.faa.gov/sites/faa.gov/files/12_phak_ch10.pdf).

For a single movable assembly with a known weight and geometry:

~~~text
required assembly CG arm =
    [target aircraft CG × (remaining aircraft weight + new assembly weight)
     − remaining aircraft moment] / new assembly weight
~~~

Use a common aircraft datum and consistent units. Include fixed accessories in the remaining aircraft and convert the required assembly CG arm into a mounting-plane location using documented geometry. Overall aircraft CG alone does not establish the original engine arm. Refine the estimate if changing mount length also changes its weight or component positions.

Display an aircraft side profile, nose left and tail right, with the firewall, baseline/proposed engine, mounting plane, propeller plane, and movement distance. This is a geometric placement illustration; a structural mount design requires loads, attachments, materials, and additional analysis.

### Loading and fuel-burn trace

Recalculate empty weight/moment, useful load, and loading points after the swap. Retain documented airframe maximum weights and CG limits unless a supported modification changes them.

- Adjust occupants, seats, baggage, equipment, ballast, and fuel by tank within applicable station limits.
- Plot the aircraft loading point and a continuous fuel-burn trace through its weight/CG envelope.
- Mark ramp, takeoff, intermediate, and landing conditions, including tank sequencing and quantity-dependent fuel arms.
- Put full-fuel payload, allowable fuel with selected loading, and payload–range tradeoffs in this same section.
- Keep published unusable fuel and oil conventions consistent with the empty-weight definition.
- Report both the reference-loading positioning result and the complete loading-envelope check; matching one CG point does not ensure all loading cases fit.

## 6. Experimental aircraft flight-test estimates

Provide a broad inventory of flight-test topics, with an estimate where the available model supports it. Each topic should identify its required data and distinguish published information, modeled predictions, and measured results. Applicability depends on the aircraft/configuration and its operating limitations; do not claim that every listed test is universally required.

Use [FAA AC 90-89C](https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC_90-89C.pdf) as an initial topic reference. The following table defines modeling scope:

| Topic | Planned treatment |
| --- | --- |
| Airspeed calibration | Published calibration or fitted measurements; show IAS/CAS/TAS differences |
| Cruise, climb, descent, ceiling | Predicted performance curves, altitude/time profiles, and comparison with measured points |
| Stalls and accelerated stalls | Estimate stall speeds versus weight, configuration, and positive load factor where lift data supports it |
| Turns | Estimate coordinated level-turn load factor, radius, rate, and sustained-turn capability versus bank/speed |
| Maneuver envelope | Plot modeled stall boundaries against supplied structural/load-factor and speed limits |
| Glide | Best glide, minimum sink, and supported propeller-state comparisons |
| Takeoff/landing and gross-weight cases | Published baselines and separately labeled engineering estimates |
| Spin behavior and recovery | Record published/observed applicability; numerical predictions need nonlinear dynamic aerodynamics, inertia, controls, and validation |
| Flutter and structural margins | Display documented limits and evidence; a performance/CG calculation cannot establish new limits |

For the initial coordinated level-turn model, use n = 1 / cos(bank), accelerated stall speed proportional to sqrt(n), and turn radius V_TAS² / [g × tan(bank)], within the model's stated assumptions and supplied limits. These relationships do not describe post-stall dynamics.

Keep spin behavior in the feature inventory. A low-order drag model and CG position cannot establish recovery characteristics; changed installations can affect inertia and behavior even with the same CG. AC 90-89C, section 6.10.4, also addresses configuration changes and spin characteristics. Add deeper dynamic predictions only when the necessary data and validation exist. Topics without a defensible estimate should show missing data and measured/reference information.

## 7. Proposed software architecture

Use a static-capable frontend with browser-based calculations and user-entered weather. The static build is intended for GitHub Pages, reached through the existing reverse proxy at aerfec.strommen.ch.

| Layer | Initial implementation default |
| --- | --- |
| UI | React, TypeScript, and Vite; shared scenario state and accessible forms |
| Calculation core | Pure TypeScript modules independent of React, network requests, and presentation units |
| Data | Versioned JSON records with TypeScript types and runtime validation; explicit units and source references |
| Data tooling | Repeatable import/digitization/validation scripts and a catalog completeness report |
| Plots and illustrations | Interactive SVG plots and scaled side-profile assets consuming computed results |
| Long calculations | A Web Worker using the same calculation modules for envelopes, missions, and optimization |
| Weather | User-entered conditions and standard-atmosphere presets; no initial network dependency |
| Persistence | Browser-local scenarios plus versioned JSON export/import; reference datasets remain immutable |
| Verification | Vitest for numerical/data tests, separate TypeScript checks, and Playwright for browser workflows |

React, TypeScript, Vite, Vitest and Playwright are now installed with locked versions. The table also retains planned layers such as worker-based long calculations; those are not yet implemented. Reference profiles, runtime validation, static builds and the initial SVG plots are implemented.

### Data and calculation interfaces

Keep separate records for SourceReference, AirframeVariant, EngineVariant, PropellerVariant, and Installation. Installations connect exact components and store their installed weights/positions and configuration effects; avoid duplicating entire engine or airframe records for every pairing.

A Scenario references those records plus atmosphere, operating settings, mission, loading, and explicit overrides. Calculation results include values/units, applicability, provenance, model/data versions, convergence status, and unavailable/infeasible reasons. Published values, extraction method, and model validation status are separate concepts: a digitized manufacturer chart still has a published source.

Normalize calculation inputs to SI and convert at input/output boundaries. Keep original source units and extraction records for auditing, including fuel US gallons versus Imperial gallons, RPM versus revolutions/second, moments versus moment indexes, and datum coordinate transforms.

Support maps, curves, loading stations, CG envelope vertices, quantity-dependent tank moments, and configuration-specific limitations. Record supported domains and model assumptions. Interpolate only within the supported map domain; any explicitly enabled extrapolation must carry its method and estimated status.

Fit uncertain aerodynamic/propeller parameters using documented observations and retain independent points for validation. Do not manufacture confidence intervals from a fit that lacks enough independent information.

### Product identity and interface

The name is **AERFEC — Aircraft Efficiency, Range, and Flight Envelope Calculator**. The intended public URL is **https://aerfec.strommen.ch/**, served by GitHub Pages through the existing reverse proxy. Relative assets allow the same build at the Pages project path and public root. Publication and DNS/proxy changes are deferred.

Use strommen.ch's dark neutral palette and Geologica typography, with compact controls, tables and result strips. The header uses public/aerfec.png, with “Aircraft Efficiency, Range, and Flight Envelope Calculator” beneath it. The browser icon remains public/favicon.ico; the footer reads “Calculated on strommen.ch” and links to https://strommen.ch. The local strommen.github.io repository is read only.

No estimate/hypothetical badges, weather-entry implementation notes or fuel-capacity confirmation warnings belong in the product UI. The tank reference remains visible. Preserve original data provenance and model assumptions in technical files. Experimental reference speeds use reviewed owner-report means; published structural/VNE limits remain authoritative for the selected profile. Small Mach text beside TAS uses local sound speed. The main power chart is TAS on Y versus requested shaft power (20–100% rated) on X. Show delivered power separately and retain calculated speeds above VNE with an envelope flag. Plot altitude on X and TAS on Y with the same selected controls. Imperial uses mph/miles/°F and US gallons. Performance shows still-air cruise range from planning fuel after reserve. Page titles are “Climb and Trip” and “Weight and Balance”; the loading chart joins the forward and aft CG limits at maximum takeoff weight. Reference CG and maximum-weight boundaries do not block calculations, charts, propeller choices or missions; a compact warning is shown only on Weight and Balance.

### Local use and GitHub Pages hosting

- Use browser-only calculations, bundled data and entered weather; no calculation backend is needed.
- Build with a relative `./` asset base and hash navigation. Test the same artifact at `/` and `/performance-calculator/` through a strict static server.
- Publish `dist/` to the GitHub Pages project origin using the prepared manual workflow when ready.
- Route `aerfec.strommen.ch/` through the existing reverse proxy to the Pages origin project directory; use the GitHub hostname for upstream Host and TLS SNI. See [HOSTING.md](docs/HOSTING.md).
- Keep the Pages origin on its `github.io` URL; the public domain terminates at the proxy. Do not add a Pages CNAME that redirects back to the proxy.
- Infrastructure, DNS and publication have not been changed.

### Calculation paper

The separate methods paper remains an unpublished local draft, excluded along with its PDF, generated files and helper scripts. Public calculation documentation is in [METHODS.md](data/METHODS.md). The six cruise and two climb holdouts are selected observations, not a full-envelope uncertainty bound.

## 8. Implementation milestones

Data collection across the full catalog continues throughout these milestones; validation anchors exercise the pipeline without holding other available records back.

The first source pass is recorded in [data/README.md](data/README.md). Next, extract exact model/serial blocks and digitize engine/aircraft charts for the validation anchors while continuing the wider catalog. Prioritize installed-package weights/CGs, propeller maps, usable-fuel/moment data, and independent performance points; these remain material gaps despite the broad source inventory.

| Milestone | Deliverables | Completion criteria |
| --- | --- | --- |
| 1. Source inventory | Expand catalog into exact variants, locate documents, record applicability/reuse terms, track missing fields | Every requested family has a research status; partial data is retained and missing sources are explicit |
| 2. Dataset foundation | Schemas/types, units/datum conventions, source records, import validation, baseline installations | Anchor records support reproducible worked examples; other available catalog records pass the same validation |
| 3. Numerical core | Atmosphere, loading/CG, engine/propeller maps, aerodynamic model, steady-flight solver | Published examples and independent performance points have documented comparisons; unsupported inputs fail explicitly |
| 4. Local baseline application | Aircraft/engine/propeller selectors, configuration controls, core performance, loading plot, saved scenarios | Complete anchor workflows work locally; changing inputs consistently updates results and source/estimate information |
| 5. Mission and profiles | Climb/descent integration, range/endurance, reserves, altitude optimization, ceiling simulation | Fuel/weight/CG remain consistent; profiles and ceiling criteria are reproducible |
| 6. Comparison tools | Performance envelope, propeller recommendation, mixture optimization, glide, payload–range in W&B, engine-position illustration | Candidate comparisons use the same conditions and objectives; plots retain applicable limits and airspeed bases |
| 7. Extended estimates | Takeoff/landing, turn/load-factor/stall outputs, flight-test topic inventory and measured comparisons | Each output declares its model/data support; unsupported dynamic behaviors remain identified |
| 8. Local release validation | Built-app browser checks, numerical/data regression fixtures, performance review, full-catalog completeness review | Local checks pass and remaining model/data limitations are documented before any hosting decision |

Milestones 1–5 now have an initial implementation for the scoped profiles, with numerical and browser checks; none is complete across the whole requested catalog. Comparison snapshots and selected glide/turn/engine-swap tools are also implemented. The first propeller-control model is implemented, with coupled RPM/pitch/power, governor stops and common-application sorting. TSIO and turbo Rotax variants use sourced continuous ratings and critical-altitude plateaus; turboprops have documented generic lapse/fuel defaults. New reference profiles retain explicit field-level model provenance, including drag classes and chord-based loading where manufacturer curves are not yet digitized. Next work is exact variant expansion, measured engine/propeller map extraction, wider independent validation, and published runway-chart support. No deployment is part of the current work.

## 9. Validation and acceptance

Run appropriate checks as each subsystem is implemented, then validate the integrated application locally.

- Reproduce published numerical examples and manually checked chart samples to source resolution.
- Validate estimated models against independent points across weight, altitude, temperature, configuration, and power; record errors and supported ranges.
- Verify unit conversion, altitude/pressure distinctions, signed datum coordinates, moment-index scaling, and no double counting of fuel/oil.
- Test turbo critical altitude, fixed-pitch/constant-speed torque balance, pitch/governor limits, static thrust, stall boundaries, and no feasible cruise solution.
- Check fuel, weight, moment, and CG consistency through missions and tank changes.
- Test heavier/lighter engine swaps and full-envelope loading cases, including configurations that preserve empty CG but fail a loaded case.
- Distinguish a simulated ceiling from reaching a data limit, operating-altitude limit, fuel limit, or maximum runtime.
- Test missing/invalid data, incompatible or hypothetical combinations, invalid weather entries, and offline operation.
- Exercise selectors, unit changes, comparison scenarios, JSON round trips, and plot labels in browser tests, including root/subpath builds.
- Ensure outputs remain GPH/NM per specified gallon and related performance values; do not reintroduce cost analysis.
- Treat model agreement and numerical convergence separately; a converged estimate still needs evidence of physical accuracy.

## 10. Reference material

Use aircraft/engine/propeller-specific documents as the source of actual data. These references support the general modeling and architecture decisions:

- [FAA Pilot's Handbook of Aeronautical Knowledge](https://www.faa.gov/regulations_policies/handbooks_manuals/aviation/phak), particularly performance, systems, and weight and balance.
- [FAA weight and balance chapter](https://www.faa.gov/sites/faa.gov/files/12_phak_ch10.pdf) for weight, arm, moment, and loading conventions.
- [FAA AC 90-89C: Amateur-Built Aircraft and Ultralight Flight Testing Handbook](https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC_90-89C.pdf), including its service-ceiling reference and flight-test topics.
- [MIT propeller performance material](https://web.mit.edu/course/16/16.unified/www/FALL/thermodynamics/notes/node86.html) for thrust, power, and efficiency relationships.
- [Hartzell propeller compatibility manual](https://hartzellprop.com/EXP-AIRCRAFT/Man-193-Vol-01.pdf) for combination-specific restrictions.
- [Van's RV-14 airspeed guidance](https://www.vansaircraft.com/wp-content/uploads/2022/03/RV-14-V-speeds-Web-Post-Rev-3.pdf) for model-specific airspeed bases and limitations.
- [PBS TJ100](https://www.pbs.cz/en/aerospace/aircraft-engines/pbs-tj100) for the turbojet distinction.
- [React with TypeScript](https://react.dev/learn/typescript), [Vite static deployment](https://vite.dev/guide/static-deploy.html), [Vitest](https://vitest.dev/guide/), and [Playwright](https://playwright.dev/docs/intro) for the proposed implementation defaults.

## 11. Data acquisition checklist

Apply this checklist to every supported engine, propeller, airframe variant, and documented installation. Per-record progress and supporting sources are tracked in [data/README.md](data/README.md); these catalog-wide tasks remain open until the required variants and fields are complete. Collection covers the full catalog wherever information is available.

### Source and applicability records

- [ ] Manufacturer, exact model/variant, model years, serial applicability, and configuration.
- [ ] POH/AFM, type certificate data, supplements, installation manuals, operating manuals, and relevant manufacturer limitations.
- [ ] Source URL, document revision, page/chart, acquisition date, units, and reuse terms.
- [ ] Classification of each value as published, measured, digitized, or estimated; estimation method, uncertainty, and supported operating range.
- [ ] Documented factory combinations, conversions, compatibility restrictions, and unresolved data gaps.

### Engine power and fuel consumption

- [ ] Rated takeoff and continuous power, RPM, torque, and time limits.
- [ ] Power/torque maps versus RPM, manifold pressure or appropriate control setting, pressure altitude, and inlet temperature.
- [ ] Fuel-flow and brake-specific fuel-consumption maps versus power, RPM, mixture, altitude, and temperature where available.
- [ ] Full-rich, best-power, best-economy, and supported lean-of-peak behavior.
- [ ] Turbocharger/supercharger characteristics, critical altitude, boost limits, and power lapse above critical altitude.
- [ ] Induction pressure losses, ram recovery, exhaust effects, accessory loads, and gearbox losses.
- [ ] Engine versus propeller RPM relationship, rotation direction, and power measurement reference.
- [ ] Fuel requirements, operating altitude limits, temperature limits, and permitted control combinations.
- [ ] For turbines: shaft-power/fuel-flow maps, torque/temperature limits, flat-rating behavior, and residual thrust where relevant.
- [ ] For jets: thrust and thrust-specific fuel consumption versus altitude, temperature, airspeed, and throttle setting.

### Engine installation and replacement geometry

- [ ] Dry engine weight and its precise equipment/fluid definition.
- [ ] Installed component weights: exhaust, induction, turbo/intercooler, cooling system, fluids, electrical equipment, pumps, gearbox, mount, and cowling.
- [ ] Engine CG coordinates relative to documented engine reference points.
- [ ] Mounting-plane, attachment-point, propeller-flange, thrust-line, and overall dimensions.
- [ ] Original installation component weights and arms, including propeller, spinner, and governor.
- [ ] Airframe datum, firewall position, original mounting position, and installation clearances.
- [ ] Fixed versus repositioned accessories, potential ballast, and geometric bounds on proposed engine movement.

### Propeller characteristics

- [ ] Manufacturer, hub/blade designation, blade count, material, diameter, pitch, and adjustment range.
- [ ] Propeller, spinner, extension, and governor weights and CG positions.
- [ ] Thrust and power coefficient maps versus advance ratio and blade angle; Reynolds/Mach applicability where available.
- [ ] Efficiency maps, static thrust, and static RPM observations.
- [ ] Blade geometry and airfoil data when needed for an explicitly estimated performance model.
- [ ] Governor range, pitch stops, feathering/reverse capability, and stopped/windmilling drag.
- [ ] Power, torque, RPM, vibration, flange, and installation restrictions.
- [ ] Ground/airframe clearances and supporting evidence for each engine–propeller pairing.

### Airframe aerodynamics and performance

- [ ] Wing area, span, aspect ratio, mean aerodynamic chord, reference locations, and relevant geometry.
- [ ] Drag polar or estimated parasite/induced-drag parameters, including their calibration basis.
- [ ] Maximum lift and stall behavior by configuration and reference weight.
- [ ] Drag/lift changes for flaps, gear, cooling openings, induction settings, fairings, floats, skis, and documented modifications.
- [ ] Published cruise speed, power, fuel flow, weight, altitude, temperature, and mixture reference points.
- [ ] Climb/descent/glide data, with propeller state and operating conditions.
- [ ] IAS/CAS calibration and published V-speeds, including units, airspeed basis, weight, and configuration.
- [ ] Structural/load-factor limits, operating-altitude limits, and published ceiling conditions.
- [ ] Takeoff/landing charts, obstacle assumptions, and documented runway/weather corrections.

### Fuel system and loading

- [ ] Total, usable, and unusable capacity by tank and tank option.
- [ ] Tank arms or fuel-moment curves versus quantity.
- [ ] Fuel grades, reference density, and temperature-dependent density data where supported.
- [ ] Tank selection, transfer sequencing, imbalance restrictions, and operating minimums where applicable.
- [ ] Whether unusable fuel and oil are already included in empty weight, preventing double counting.
- [ ] Oil capacity, loading convention, and arm.

### Weight and balance

- [ ] Representative empty weight and moment, clearly identified as an example.
- [ ] Fields for aircraft-specific empty weight, moment, and equipment records.
- [ ] Maximum ramp, takeoff, landing, and zero-fuel weights where applicable.
- [ ] CG envelopes by weight, category, and relevant configuration.
- [ ] Datum definition, coordinate signs, moment-index scale, MAC length, and MAC leading-edge station.
- [ ] Seat positions and adjustment ranges; baggage areas, equipment stations, and ballast locations.
- [ ] Individual and combined baggage limits, station limits, and floor-loading limits.
- [ ] Documented changes to loading limits associated with specific modifications.

### Illustration and validation assets

- [ ] Licensed aircraft side profiles, nose left, with scale and reference points.
- [ ] Firewall, datum, engine-mount, engine-CG, propeller-plane, and loading-station coordinates.
- [ ] Engine outlines/dimensions suitable for the installation illustration.
- [ ] Published worked examples and independent flight-test points for checking calculations.
- [ ] A per-aircraft completeness report identifying which calculations the available data can support.

### Atmosphere and airport reference data

- [ ] User-input definitions and units for field elevation, altimeter setting, temperature, and optional dew point.
- [ ] User-input definitions and interpolation assumptions for optional winds and temperatures aloft.
- [ ] Standard-atmosphere constants, humidity treatment, and manual-profile assumptions.
- [ ] Runway lengths, elevations, slopes, surface information, and relevant declared distances where needed.

### Extended performance and flight-test modeling inputs

- [ ] Low-speed/static propulsion, ground-effect, rolling/braking, and transition data for changed-installation takeoff/landing models.
- [ ] Documented stall, maneuver/load-factor, stability, control, spin, and flutter information with exact configuration applicability.
- [ ] Control geometry, deflections, trim characteristics, stability/control derivatives, and nonlinear aerodynamic data for any future dynamic model.
- [ ] Aircraft/component moments of inertia and their changes with installation/loading for any future dynamic model.
- [ ] Measured flight-test conditions/results and a per-topic record of whether an estimate, reference value, or additional data is available.


The [requested-option manifest](data/catalog-requirements.json) and [coverage report](docs/CATALOG_COVERAGE.md) keep the named catalog scope reviewable and checked in CI. RAJAY IO-360-A1A references engine STC SE32WE and airframe AFMS SA1411WE; its declared continuous power curve is distinct from the base rating and three-minute takeoff limit. See [deployment review](docs/DEPLOYMENT_REVIEW.md) for current release preparation and the owner-reviewed draft-paper status.
