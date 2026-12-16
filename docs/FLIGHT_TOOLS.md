# Flight envelope, icing and air-data tools

The Envelope, Icing and Calculator tabs share an independent aircraft selection and air-data state. Changing these tools leaves the general-aviation scenario intact. All calculations run in the browser. Relative asset paths and hash routes work at both a domain root and a GitHub Pages project path.

**View in Envelope** and **View in Icing** copy the Performance aircraft, loaded weight, lift settings and cruise condition into the selected chart. The marker uses the scenario’s air density and speed of sound. Static pressure determines pressure altitude. The icing overlay uses the ISA temperature offset at cruise.

**View in Envelope** from Climb & Trip plots the mission at its cruise-start reference weight. Each checkpoint uses the scenario atmosphere at its elevation. Climb holds the selected EAS, cruise speed updates as fuel burns and descent holds its own automatic or manually entered TAS. The elevation change is destination minus departure, initially zero. On Weight & Balance the green dot shows takeoff after taxi and the red dot shows landing with the remaining fuel. Trips without a solution have no landing marker.

Local development: `npm install`, then `npm run dev`. Open the displayed local URL with `#envelope`, `#icing` or `#calculator`. Build with `npm run build`; numerical checks use `npm test`, and static-site browser checks use `npm run test:e2e` after building.

## Sources and data boundaries

The separate [explorer catalog](../data/explorer/README.md) lists all aircraft variants, speed and altitude limits, reference masses, wing areas, source links and row notes. The [base models](../data/explorer/aircraft.json), [families](../data/explorer/families.json), [GA profiles](../data/models.json) and [icing curves](../data/explorer/icing.json) supply the inputs. The [fleet table](../data/explorer/FLEET.md) explains the type counts. No licensed SAE numerical qualification tables are included.

Published VMO/MMO, VNE and altitude limits define the high-speed and upper boundaries where available. Undigitized fields use explicit family references. A reference mass is not necessarily the precise approved mass of every weight, engine or modification variant: several variants intentionally share the same geometry or mass model. Where a source lists IAS without a calibration table, this version uses its numerical value as CAS; the source note identifies that choice.

The displayed lower boundary is a **reference 1g lift model**, not a digitized aircraft buffet or thrust-limited envelope. Clean/landing lift coefficients are editable and generally use class reference values. The Rocket values are fitted to the catalog's reference stall speeds. The chart does not include thrust availability, buffet, maneuver-load margins, flap placards, tail-specific modifications, RVSM restrictions or a complete AFM configuration envelope.

## Atmosphere and air data

The independent tools use dry-air ideal-gas relations and the lower layers of the [U.S. Standard Atmosphere 1976](https://ntrs.nasa.gov/citations/19770009539). Pressure altitude is the standard-atmosphere geopotential altitude corresponding to static pressure. Density altitude is the standard-atmosphere altitude corresponding to actual density. The model covers −5,000 to 32,000 metres (approximately −16,404 to 104,987 feet); density altitude must also lie in that domain. Supported static temperature is 150–400 K and supported speed ranges from Mach 0 to Mach 3.

Constants: sea-level pressure 101,325 Pa, temperature 288.15 K, dry-air gas constant 287.05287 J/(kg·K), gravity 9.80665 m/s² and ratio of specific heats 1.4. The lapse rates are −0.0065 K/m below 11 km, zero from 11 to 20 km, and +0.001 K/m from 20 to 32 km. Pressure follows the hydrostatic lapse-rate formula, or its exponential isothermal form.

For static pressure `p`, absolute static temperature `T` and Mach `M`:

- Density: `rho = p / (R T)`.
- Speed of sound: `a = sqrt(gamma R T)`; TAS: `V = M a`.
- Through Mach 1, the impact pressure is `qc = p [(1 + (gamma−1) M²/2)^(gamma/(gamma−1)) − 1]`.
- Above Mach 1, the Rayleigh pitot relation gives `qc = p [(1.2 M²)^3.5 × (6 / (7 M² − 1))^2.5 − 1]`. This accounts for total-pressure loss across a [normal shock](https://www.grc.nasa.gov/www/BGH/normal.html). The inverse uses bisection on the supersonic branch.
- CAS is the sea-level standard-temperature speed producing the same impact pressure. It includes compressibility and is not obtained by multiplying TAS by the square root of density ratio.
- Total air temperature with recovery factor `r`: `TAT_K = T [1 + r (gamma−1) M²/2]`. The default recovery factor is 1.0 and can be edited in the Calculator. Temperatures are converted to kelvin before this calculation.
- Freestream mass flux: `G = rho V`. The requested “mass flow” has units of mass per area per time; total mass flow through an inlet would additionally require its effective area. `1 lb/(in²·s) = 703.06958 kg/(m²·s)`.

The compressible-flow relations are described in [NASA's isentropic-flow reference](https://www.grc.nasa.gov/www/BGH/isentrop.html). The model omits humidity corrections, probe position errors and variation in the specific-heat ratio.

## Display units

The app shares one display preference across all tabs. Calculator inputs retain their entered values and original unit systems. Changes to display units convert from the original inputs without feeding rounded display values back to the solver. Earlier saved inputs default to Aviation units. A temperature difference uses only the scale factor, while an absolute Fahrenheit temperature also requires the 32 °F offset.

| Display | CAS and TAS | Altitude | SAT and TAT | Cloud length | Air and water mass flux |
| --- | --- | --- | --- | --- | --- |
| Aviation | kt | ft | °C | nm | lb/(ft²·s) |
| Imperial | mph | ft | °F | mi | lb/(ft²·s) |
| Metric | km/h | m | °C | km | kg/(m²·s) |

Cloud water concentrations and particle sizes retain the CFR units of g/m³ and μm. Source notes use the original source units. Air mass flux is distinct from the water flux on the Icing tab, which uses water concentration in place of air density.

For an ISA check at Mach 0.78 and 35,000 ft, air density is about 0.379597 kg/m³ and TAS is about 231.30 m/s. Their product is approximately 87.80 kg/(m²·s), equivalent to 17.983 lb/(ft²·s) or 0.124881 lb/(in²·s). A square foot has 144 square inches. See the [NASA mass conservation relation](https://www.grc.nasa.gov/www/k-12/airplane/mass.html).

## Solving arbitrary input combinations

The state has three independent variables: Mach, static pressure (represented by pressure altitude) and static temperature. Selecting Assume ISA adds the relation `T = T_ISA(pressure altitude)`, reducing the usual requirement to two independent inputs. Unchecking ISA normally requires three independent inputs. Entering extra consistent values is supported.

A bounded, multiple-start nonlinear least-squares solver minimizes scaled residuals of all entered quantities, including the ISA relation when enabled. It uses a finite-difference Jacobian, damped normal equations and a rank check. The current implementation uses 17 starting states and at most 90 iterations per state. Acceptance tolerances are 0.5 kt for speeds, 0.001 Mach, 0.3 °C, 50 ft for altitudes and 0.0005 lb/(in²·s) for mass flux.

Dependent inputs do not establish a full condition. For example, pressure altitude and density altitude coincide under ISA and do not determine speed. ISA temperature in the isothermal layer does not determine a unique altitude. Some other combinations can yield multiple states: ISA TAT and mass flux can have two solutions even below the tropopause. Under ISA, Mach 0.64 at 20,000 ft and Mach 1.098 near 47,461 ft give the same CAS and TAT. Adding pressure altitude distinguishes them. The interface reports incomplete, conflicting, invalid or ambiguous inputs instead of choosing an arbitrary state. The multiple-start numerical search is not a mathematical proof that every possible root has been found.

Inputs remain editable; calculated fields become additional inputs if edited. Clearing an input releases that constraint. The handoff buttons retain the solved Mach, pressure altitude, SAT and recovery factor as a chart marker and navigate to the requested tool. The chart temperature offset is set to the solved SAT minus local ISA SAT. A subsequently changed chart temperature profile does not alter the saved calculator point; the inspector identifies any temperature difference.

### Editing a chart point

Both charts use the Calculator’s eight fields, unit conversion, ISA constraint, TAT recovery and solver. Selecting a profile or clicking the plot seeds the editor with the current axis speed, pressure altitude and, for a nonstandard atmosphere, SAT. On a solved point, a new speed or mass flux replaces the prior speed input. A new altitude replaces the other altitude and entering SAT or TAT releases ISA and replaces the other temperature. Use **Clear inputs** to enter a different independent combination. Changing axis preserves the point and selects the new speed coordinate for editing.

A solved edit updates the plotted point, temperature profile and icing results. For a point sent from Calculator, a direct edit updates the Calculator inputs too. Clicking a separate point leaves the original marker available for comparison. An incomplete or conflicting edit hides the corresponding selection and its results until the inputs solve again.

## Envelope and speed schedules

Envelope and Icing share a saved horizontal axis. Mach is the default. KCAS and KTAS always use knots, regardless of the display units for other fields. The chart converts each boundary, profile and test region at its local altitude. KCAS uses static pressure, while KTAS uses the local speed of sound for the selected ISA offset. Calculator and scenario markers and trip checkpoints retain their own air data. Chart clicks invert the selected speed at the clicked altitude. Changing axes preserves the selected flight condition.

At a specified pressure altitude, the upper speed is `min(M_from_VMO(p), MMO)`. The Rocket uses its VNE CAS branch without a separate MMO. Recorded low-altitude speed branches are applied where present, including the ERJ transition from 250 knots at 8,000 feet to 320 knots at 10,000 feet.

The [787 type certificate](https://www.easa.europa.eu/en/downloads/7302/en) specifies equivalent airspeed. For that branch, `M = EAS × sqrt(rho0 / (gamma p))`. For GA models with a true-airspeed VNE, `M = TAS / sqrt(gamma R T)`, so the selected temperature offset affects that boundary.

The GA adapter carries mass, wing area, engine count and any available stall and VNE data forward. Where a stall speed exists, it sets the reference lift coefficient from wing loading and sea-level dynamic pressure. The other defaults use clean/landing CLmax of 1.5/2.0. In the absence of VNE, the comparison cap uses the larger of twice clean stall speed and 1.22 times the cruise reference. With no cruise observation, the propeller model takes 91% of the sea-level parasite-drag balance speed `[2 × 0.78 × installed power / (rho0 × S × CD0)]^(1/3)`. The light jet fallback is 230 knots. Class altitude caps are 30,000 ft for turboprops, 18,000 ft for the light jet, 25,000 ft for turbocharged pistons, 20,000 ft for retractables and selected fast kits, and 12,000 or 15,000 ft for remaining pistons based on a 45 kt stall threshold. These inputs are marked as references in the interface.

Using `q = gamma p M² / 2`, the reference 1g lower speed is:

`M_min = sqrt[2 W / (gamma p S CLmax)]`.

`W` is the selected fraction of catalog takeoff mass multiplied by gravity; default fraction is 80%. The outer lower boundary transitions linearly from landing CLmax at zero pressure altitude to clean CLmax at the editable transition altitude, initially 3,000 feet. A separate clean boundary is available. This is a configuration convention for the chart, not an automatic flap schedule. In Mach/pressure-altitude coordinates this lift model and the CAS/MMO boundaries do not depend on SAT; SAT changes inspected TAS, TAT, density, mass flux and icing membership.

Six lines show minimum, medium and maximum **speed schedules versus altitude**, not rate-of-climb or elapsed-time trajectories. Published medium baselines include Boeing 737NG 250/280/.78 climb and .78/280/250 descent, Airbus 250/300/.78 climb, and ERJ 270/.56 fuel-conservation climb. Sources are attached to the corresponding aircraft records. Other families use catalog CAS/Mach reference controls. Below 10,000 feet the generated schedules ramp toward at most 250 knots; initial climb uses 1.12 times clean reference stall speed, and arrival ends at 1.3 times landing reference stall speed. The minimum/maximum schedules vary transport/business CAS by ±25 kt and Mach by ±.035; the piston variation is ±10 kt and ±.025. The generated arrival shape and variations are reference schedules rather than published complete procedures.

Five cruise examples cover economy, typical, high speed, high altitude and low-altitude transit. The expanded families use the cruise Mach in their profile. GA targets divide reference cruise knots by 620. For the original entries, typical targets use .78 for the main transport families, .74 for ERJ (.78 for XR), .80 or .85 for Gulfstreams, MMO minus .02 for Citations, and .35 for the Rocket. Target speeds are limited to the selected boundary. Schedule altitudes are capped where the lift and speed boundaries meet, even if the catalog altitude ceiling is higher. Points outside the reference envelope remain inspectable and calculator markers are retained outside it.

### Concorde

The production 101 and 102 share a reference envelope. [British Airways](https://www.britishairways.com/content/information/about-ba/history-and-heritage/celebrating-concorde) gives Mach 2 cruise and 60,000 ft. The [Museum of Flight](https://www.museumofflight.org/Exhibits-and-Events/Aircraft/concorde) provides the reference weight and wing area.

The upper boundary follows [Christopher Orlebar’s description, pp. 4–5](https://mach-2-magazine.co.uk/wp-content/uploads/2016/05/Mach-2-magazine-May-2016.pdf#page=4). VMO rises from 300 kt at sea level to 400 kt at 5,000 ft, holds to 32,000 ft and rises to 530 kt at 43,000 ft. Indicated speed is treated as calibrated speed. The chart applies both MMO 2.04 and the 127 °C ideal total-temperature limit, so warm air can lower the Mach limit. The latter uses `M = sqrt(5 × (400.15 K / T − 1))` independently of the Calculator’s probe recovery factor.

The modeled lower speed floor rises linearly from zero to 250 kt at 10,000 ft, holds through 41,000 ft and rises to 300 kt by 45,000 ft. The lift constraint still applies, with reference clean and landing lift coefficients of 0.85 and 1.0. The six schedules and five points illustrate subsonic cruise, acceleration and supersonic operation. These approximations omit weight-specific speed schedules and CG limits.

## Icing windows and chart projection

The regulations define environmental envelopes primarily in **static temperature and altitude**, not Mach and altitude. The chart therefore projects each window through an explicit `SAT(h) = ISA(h) + temperature offset` profile. The same profile provides the temperature for a clicked chart point. Changing the temperature offset moves the bands. A chart click cannot independently determine cloud droplet size, cloud length, installation concentration or probe exposure; those are separate controls.

The source requirements are [14 CFR Part 25 Appendix C](https://www.ecfr.gov/current/title-14/chapter-I/subchapter-C/part-25/appendix-Appendix%20C%20to%20Part%2025), [Part 25 Appendix O](https://www.ecfr.gov/current/title-14/chapter-I/subchapter-C/part-25/appendix-Appendix%20O%20to%20Part%2025) and [Part 33 Appendix D](https://www.ecfr.gov/current/title-14/chapter-I/subchapter-C/part-33/appendix-Appendix%20D%20to%20Part%2033). Official annual-edition figure PDFs are linked in the data file. Their figures were checked against the current eCFR text on the recorded date.

CFR figure coordinates and water-content curves are manually read, rounded and stored as piecewise-linear data. They are **graph digitizations, not exact regulatory numerical tables**, and no numerical accuracy tolerance has been established. Appendix D endpoint segments are continued locally to cover the D1 boundary; water values are returned only inside D1. The source figures govern fine boundary and qualification questions. The chart finds horizontal band boundaries with a 125-foot scan and bisection at membership changes. It retains separate intervals.

The selected aircraft’s speed limits and ceiling clip every shaded layer. Changing layer visibility keeps the chart scale fixed. **Conditions at Selected Point** evaluates each window at the inspected pressure altitude and SAT, including points beyond the aircraft speed limits or ceiling. Changing aircraft on the Icing tab retains the inspected coordinates. The base conditions remain available with shading switched off. The optional test rows follow their layer selections. A dash indicates unavailable data, including conditions outside a specification window. Zero is shown explicitly when specified.

### Appendix C

Continuous and intermittent maximum conditions use their separate altitude/temperature windows, MED-dependent LWC curves and horizontal-extent factors. Intermittent Figure 5's dashed possible extent has a separate toggle and appearance; it is not silently treated as the solid window. Standard horizontal extents are 17.4 nm continuous and 2.6 nm intermittent.

Water content is interpolated in MED and SAT. Extent factors are interpolated against logarithmic distance. No MED, temperature or distance extrapolation is supplied beyond the stored C curves; the UI explains when a water value is unavailable. The continuous MED range ends at 40 μm; intermittent ends at 50 μm.

The fixed takeoff case is separate: 0.35 g/m³ liquid, 20 μm MED, −9 °C surface SAT and the surface to 1,500 feet AGL. An editable surface pressure altitude defines its height range. Surface temperature is inferred using the selected temperature-profile lapse. This case has no invented horizontal cloud length or exposure duration.

### Appendix O

Freezing drizzle and freezing rain have separate temperature/altitude windows and `<40 μm` / `>40 μm` MVD spectrum groups. MVD is distinct from the maximum drop diameter: drizzle maximum diameters are 100–500 μm; freezing rain exceeds 500 μm. Maximum vertical extents of 12,000 feet for drizzle and 7,000 feet for rain are displayed as additional cloud constraints; they are not substituted for the environmental altitude window.

LWC is interpolated from the corresponding figure curve and scaled by `1.266 − 0.213 log10(H_nm)`. This version reports spectrum group and diameter limits but does not output a full sampled cumulative droplet spectrum. Nonpositive scale factors produce no water-content value.

### FAA Part 33 Appendix D and EASA CS-25 Appendix P

[EASA CS-25 Appendix P](https://www.easa.europa.eu/en/document-library/easy-access-rules/online-publications/easy-access-rules-large-aeroplanes-cs-25?page=71) covers mixed-phase and ice-crystal conditions in deep convective clouds. Figures 1–3 and Table 1 in [CS-25 Amendment 16, pages 29–31](https://www.easa.europa.eu/en/downloads/18323/en#page=29) match Figures D1–D3 and Table 1 in [14 CFR Part 33 Appendix D](https://www.govinfo.gov/content/pkg/CFR-2025-title14-vol1/pdf/CFR-2025-title14-vol1-part33-appD.pdf). Both references share one layer and one results row. The shared data describe the atmospheric conditions. Each authority defines its own certification requirements.

Figure D1 and Figure 1 describe **one continuous region in pressure altitude and ambient temperature**. The dotted teal shading on the speed chart shows where the selected static air temperature profile crosses that region, clipped to the aircraft envelope. Neither Mach nor sensor recovery changes this temperature test.

At zero offset the [standard atmosphere](https://www.faa.gov/sites/faa.gov/files/FAA-H-8083-28A_FAA_Web.pdf#page=75) cools through −40 °C near 27,800 ft, then levels off at −56.5 °C near 36,100 ft. At 35,000 ft, ISA gives −54.3 °C and the figure spans roughly −50 to −34 °C. The cold edge reaches −56.5 °C near 38,000 ft, putting ISA back inside. The full model intervals are approximately 9,200–27,800 ft and 38,000–45,800 ft. The E175 LR ceiling clips the upper interval at 41,000 ft. At ISA +5 °C the two intervals join. A gap describes the chosen temperature profile and does not imply the absence of icing.

The D1 vertices were read from the outline centerlines against the altitude and temperature grid, with the diagonal edges extended to the horizontal segments. The short warm plateau reads about −3.3 °C up to 19,800 ft and the −60 °C plateau begins near 39,750 ft. All coordinates are approximate.

Figure D2 provides altitude/temperature TWC; Figure D3 scales it from the 17.4-nm reference using logarithmic-distance interpolation, without extrapolating beyond the stored 4.5–300 nm range. Ice MMD is reported as the 50–200 μm equivalent-sphere range.

Below −20 °C the shown liquid content is zero. From −20 to 0 °C, for cloud lengths up to 50 nm, the shown LWC is the Table 1 **upper permissible liquid portion**, up to 1.0 g/m³ and no more than TWC; IWC is the remainder. Table 1 separately specifies an indefinite-exposure liquid limit of 0.5 g/m³. It does not supply an interpolation for finite cloud lengths above 50 nm, so this version leaves that liquid/ice split unresolved while retaining TWC. The reported split is not a measured liquid fraction.

For all finite horizontal cases, exposure is `H / TAS`. Water mass flux is `(TWC / 1000) × TAS` in SI units before conversion to the selected display units. This is freestream water crossing unit area, without droplet collection efficiency or a geometry-specific accretion model.

## Optional Test Layers

The default Icing view enables Appendix C, O and D / P layers and the intermittent extension. §33.68, AMC 25.1324, §25.1323 and both Appendix B layers start unchecked. **Test Conditions at Selected Point** shows values for the selected layers. Version 4 turns off the former §33.68 default once for version 3 sessions and retains subsequent choices. A match identifies an environmental or test condition only. Applicability depends on the aircraft, system, installation and test procedure.

AMC 25.1324 restricts the visible shading to the union of the mixed and glaciated probe regions. §25.1323 restricts it to the heavy-rain altitude interval. Selecting both shows only their intersection. These filters paint no layer of their own. The aircraft boundary still clips all shading, including engine and Appendix B overlays. Point tables report the selected conditions independently of chart clipping.

- [14 CFR §33.68(c), Table 1](https://www.law.cornell.edu/cfr/text/14/33.68) gives in-flight engine icing test cases. The plot uses the Celsius column and ideal total temperature in kelvin, `TAT = SAT × (1 + 0.2 M²)`. Sensor recovery affects the Calculator readout separately. The chart inverts the relation for each temperature bound at 100 ft intervals and includes the atmospheric layer boundaries and the intersections with the plot edges. Jet and turboprop holding cases appear separately. Both glaze cycle phases and their individual minimum concentrations are shown. The table excludes ground idle demonstrations from paragraph (d).
- [EASA AMC 25.1324 §12, pp. 104–105](https://www.easa.europa.eu/en/downloads/18323/en#page=104) describes exposure cases and encounter ranges. The filter boundaries are modeling choices. The mixed region includes Appendix P from −40 to 0 °C and the same temperature range at 20,000–30,000 ft. Glaciated coverage includes Appendix P plus altitudes above 30,000 ft through the last plotted peak curve at 55,000 ft, from −70 °C to ISA +30 °C. The model uses rounded readings of the peak curves. It interpolates along each supported altitude range and then between temperatures. Mixed-phase TWC uses peak × 0.65 × 1.175 for the 2.6 NM reference. The two-minute minimum test duration is separate from the reference distance. No TWC is assigned beyond curve coverage.
- [14 CFR §25.1323(i), Table 1](https://www.law.cornell.edu/cfr/text/14/25.1323) supplies three heavy rain cases up to 10,000 ft. The model uses the nautical mile column consistently across display units. Each row gives its own concentration, droplet diameter and time at the selected TAS.
- [14 CFR Part 33 Appendix B](https://www.law.cornell.edu/cfr/text/14/appendix-B_to_part_33) supplies separate rain and hail profiles. Both span sea level through 46,000 ft. Fill intensity scales with each profile’s concentration relative to its own maximum. Water contents are linearly interpolated between table altitudes. Median diameters come from Tables B3 and B4. Exposure durations follow [§33.78(a)(2)](https://www.law.cornell.edu/cfr/text/14/33.78).

## AS5562 probe reference

The Icing tab supports local reference cases for electrically heated pitot and pitot-static probes. [SAE AS5562](https://saemobilus.sae.org/standards/as5562-ice-rain-minimum-qualification-standards-pitot-pitot-static-probes) (reaffirmed February 2020) defines discrete qualification conditions. Clicking a chart point reports the environmental models above. It cannot establish an AS5562 case or demonstrate probe qualification.

1. Open **Icing → AS5562 Probe Reference → Local reference cases** and select an authorized JSON case file. The browser reads it in memory. AERFEC includes no licensed tables in the site, sends no case data to a server and excludes the loaded data and plot preview from saved sessions. Unload the file or refresh to clear it. Keep private files in the ignored `private-references/` directory, outside `public/` and `dist/`.
2. Confirm the application cruise altitude, which starts at the selected profile altitude capped by the aircraft ceiling. Choose the class for the installation and function, including the appropriate 2a or 2b application, or R for rotorcraft. Confirm any higher class requirement independently. Select the probe type and case to view the reference angles, particle sizes and exposure sequence.
3. Choose the facility conditions and enter an installation concentration factor for the applicable environment to see local contents and flux. Use **Plot reference** or **Plot tunnel point** to inspect the corresponding atmosphere. Aircraft envelope clipping affects chart shading only.

The file format is defined by `ProbeLibrary` in [probeCases.ts](../src/tools/probeCases.ts). [Synthetic test inputs](../src/tools/probeCases.test.ts) demonstrate the format. The importer validates structure and ranges. Users must verify the data and revision against their own authorized copy.

For §3.3 scaling, reference TAS and SAT determine the exact calculated Mach and ideal total temperature. The listed Mach is shown separately and controls the scaling review criteria. A speed or temperature constraint preserves [ideal total temperature](https://www.grc.nasa.gov/www/BGH/stagtmp.html) independently of the Calculator recovery factor. Each stage scales liquid and ice content separately by reference TAS divided by tunnel TAS. Multiplying each scaled content by the installation factor gives local content. The model enforces applicable ice-crystal altitude restrictions and flags reductions requiring review. Rain uses calibrated speed with user-selected altitude and SAT within the case limits. Deicing uses event-based timing and starts at the corresponding liquid case altitude as a modeling choice.

The panel supports test planning. Facility calibration, mounting, power, collection efficiency, measured pressure errors, timing tolerances and other physical test evidence under §§3–5 require independent review. The calculator cannot determine acceptance.

## FAA peak water and custom probe cases

The public [FAA/EASA/TCCA/ANAC CWI-4 engine air-data probe icing guidance](https://www.faa.gov/aircraft/air_cert/design_approvals/engine_prop/engine_prop_regs/engine_prop_tvalidation/capp/icing_CWI_4), Appendix 1 draft AC §6.2, supplies the default peak-water method: Appendix D's **17.4-nm reference TWC divided by 0.65**. This public draft guidance is distinct from the CFR mean-water conditions. A user-controlled installation concentration factor is then applied to obtain local TWC and local flux. [NASA's HIWC probe-anomaly study](https://ntrs.nasa.gov/citations/20240007205) provides additional context for freestream versus installed concentration.

The automatic mixed-phase split uses the Appendix C intermittent LWC curve at the selected MED and remaining peak water as ice; below that curve's cold range the water is ice. If the selected MED is outside a usable curve, a custom probe split can be entered. LWC, IWC, ice MMD, exposure time and concentration factor are editable. Initial MMD 100 μm, duration five minutes and concentration factor 1 are **user case defaults**, not reproduced AS5562 qualification values. No universal installation concentration is asserted. The automatic peak case returns no value outside Appendix D; a custom case can still be inspected there.

## State and validation

The independent controls, calculator inputs and transferred marker are saved under `aerfec.flight-tools.v1`, separate from the existing aircraft scenario and theme. Saved numerical controls and aircraft identifiers are validated on load; derived marker fields are recomputed. Storage denial or full storage does not prevent use. Theme controls remain shared with the app.

Numerical tests cover the atmosphere inverses, CAS/Mach and TAT relations, mass-flux conversion, independent/dependent/conflicting calculator combinations, every aircraft's generated schedules and cruise points, icing-window edges, cloud scaling and custom probe cases. Browser tests cover desktop/mobile navigation, full-width layout, state isolation and persistence, calculator handoffs, chart selection, custom water inputs, themes and blocked storage. The same built site is checked under a GitHub Pages project prefix.
