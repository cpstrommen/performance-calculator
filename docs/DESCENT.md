# Descent Models

AERFEC draws two kinds of descent. **Climb & Trip → View in Envelope** transfers a specific mission, including weather, payload, power, fuel and both field elevations. **Envelope → Arrival + approach** draws three reference schedules for comparing speeds against an aircraft boundary. The latter has no route, engine power balance, time or fuel budget. The results can look different even with the same aircraft selected.

The [fleet audit](DESCENT_AUDIT.md) contains one calculated trip per supported stock aircraft. The [catalog report](CATALOG_COVERAGE.md) identifies which entries use family, engine or geometric approximations. The trip model covers piston and propeller turbine installations, including symmetric twins. The SubSonex remains outside the shaft-power model.

## Entering a Trip

- Enter departure, destination and cruise as actual elevations above mean sea level in the selected units. Editing **Dep Elev** also updates the departure field under Atmosphere. **Dest Elev** remains fixed when departure changes. The cruise altitude must reach both elevations. A destination at cruise altitude requires no descent.
- The surface temperature and pressure model are referenced to departure. After changing elevation, use the ISA preset if the temperature should also follow standard conditions. [Weather Aloft](ADVANCED_PERFORMANCE.md#weather-aloft) interpolates temperature and along-track wind by height from the departure field. Both vertical phases use this profile. Local runway overrides apply only to the corresponding runway calculation.
- Descent rate is a positive downward speed. For example, 8,000 ft cruise to 2,500 ft destination at 500 ft/min gives 11 minutes. Moving the departure from 0 to 1,500 ft changes the climb, local atmosphere and possibly fuel consumption. It leaves the 5,500 ft of descent unchanged.
- Automatic **Descent speed (TAS)** displays the true speed at the top. Typing a speed requests constant TAS throughout descent. Automatic **Descent fuel flow** displays the time-weighted average for all engines. Typing a flow fixes total fuel volume per hour, independent of the speed override. The auto buttons restore each calculation separately.
- The loading calculation includes start and taxi fuel before departure. The red landing marker uses the fuel remaining after the last descent step. Reserve is compared with this remaining fuel. It is never subtracted a second time.

## How the Speed Target Is Chosen

The [FAA Airplane Flying Handbook, chapter 3](https://www.faa.gov/sites/faa.gov/files/regulations_policies/handbooks_manuals/aviation/airplane_handbook/04_afh_ch3.pdf) describes descent control through power and attitude. The [Cessna 172S handbook](https://storage.googleapis.com/bravosite-assets/POH/Cessna-172S-POH-Steam.pdf#page=92) leaves descent power to the pilot. The [Cirrus SR20/SR22 operations manual](https://befa.org/wp-content/uploads/2021/04/FOM-SR20-and-SR22-Avidyne.pdf#page=58) discusses planning around height, distance, time, restrictions and engine care. A single fixed descent speed cannot describe every flight in these aircraft.

Three stock installations use the normal power-on descent speed from a specific handbook as an initial target. AERFEC approximates indicated speed as calibrated speed where the installation correction is unavailable.

| Profile | Reference | How it is used |
| --- | --- | --- |
| [Warrior II, PA-28-161](https://www.hanscomaeroclub.com/wp-content/uploads/2024/10/Piper-Warrior-PA28-161-POH.pdf) | 126 KIAS | Power-on reference, subject to the power available at the requested rate |
| [Archer II, PA-28-181](https://mfgl.lspl.ch/fileadmin/mfgl_content/Download/HB-PKG_POH_Rev_16.pdf#page=88) | 122 KIAS | Power-on reference with the same constraints |
| [Dakota, PA-28-236](https://www.condoraero.com/wp-content/uploads/2025/06/Piper-PA-28-236-POH.pdf#page=94) | 137 KIAS | Starts a new trip at the handbook's 1,000 ft/min reference rate |

The handbooks describe particular power, mixture and propeller procedures. AERFEC uses the speed anchors and the Dakota rate. Its fuel model does not reproduce those full procedures. Other aircraft start at 500 ft/min. Replacing the stock engine or fixing an extended flap position switches to the calculated speed target.

For a calculated target, [tripDefaults](../src/core/mission.ts) evaluates the configured drag polar at mid-descent altitude and post-taxi mass. Let `s` be positive sink rate, `V` true speed, `D` drag, `m` mass and `g` gravity. The model solves the high-speed branch of

```text
D(V) V = 0.65 ηcruise Pcruise + 0.5 m g s
```

The 65% power fraction and half of the potential-energy release are comparison assumptions. They allocate some of the released energy to speed and the remainder to reduced power. If the cruise solution is unavailable, the preliminary target uses available power. A valid mission still needs a cruise solution. The result is converted to calibrated speed in the local atmosphere, then back to TAS at cruise altitude.

The upper bound is 98% of the applicable speed limit or model ceiling (400 kt or Mach 0.65, whichever is lower). At the top, another bisection reduces the target if required drag power exceeds available useful power plus the gravitational contribution. The check uses post-taxi weight for drag and zero-fuel weight for gravitational power to avoid relying on fuel that might be gone by descent. The Warrior II audit illustrates the effect of this check at 8,000 ft. Each sample retains a lower bound of 1.2 times the configured stall EAS, converted locally. Impossible limits or a manual speed outside the supported range prevent a trip solution.

## From Cruise to Arrival

The first descent point shares altitude, elapsed time, distance, mass and fuel with the last cruise point. The speed can change between the points. A horizontal connection at cruise altitude represents an instantaneous change of phase. Spreading that speed change over the first 500 ft would create a false diagonal segment on the Envelope chart.

[descentSchedule](../src/core/descent.ts) divides the altitude loss into equal steps no greater than 500 ft. Automatic speed holds KCAS until the last 3,000 ft above the destination for pistons or 5,000 ft for turboprops. It then reduces the target linearly toward a numeric CAS approximation of 1.3 times the post-taxi stall EAS in the active configuration, capped by the initial CAS. A short descent uses only the fraction of slowdown that fits. The approach height and multiplier are modeling choices. The selected flap position remains fixed during descent. The solver checks a known VFE after conversion to local TAS. The endpoint represents arrival at field elevation. The separate [landing calculation](ADVANCED_PERFORMANCE.md#takeoff-and-landing) uses the resulting mass.

Holding calibrated speed produces a nearly vertical segment in KCAS, while true speed and Mach change with local density, temperature and pressure. During the terminal reduction all three can change. A manually fixed TAS produces a vertical KTAS segment throughout. See [air data and plotting](FLIGHT_TOOLS.md) for the axis conversions.

## Distance, Mechanical Energy and Fuel

For each step, the two endpoint speeds determine the mean TAS and change in kinetic energy. Positive wind is a tailwind. With SI units throughout, the step equations are

```text
dt          = (h_start − h_end) / s
V           = (V_start + V_end) / 2
Vhorizontal = sqrt(V² − s²)
distance    = (Vhorizontal + wind) dt
load factor = Vhorizontal / V
Pshaft      = [D V + m ((V_end² − V_start²)/(2 dt) − g s)] / (η N)
```

The [drag model](../data/METHODS.md) uses midpoint density and the indicated load factor. The last equation gives per-engine power for `N` operating engines and the scenario propeller efficiency. Gravity and deceleration both reduce the power required. The descent calculation uses constant efficiency as a proxy for the installed propeller's off-design map. The code first reserves the horizontal descent distance, solves the remaining cruise distance, then evaluates each descent fuel step using actual remaining mass.

Piston power has an 8% rated-power floor for fuel calculation. Turboprops use their idle-flow schedule at zero output. At the upper end, fuel flow is capped at local power availability. The app identifies either constraint. If an automatic flow is displayed before a complete trip can be calculated, it uses the post-taxi mass as a starting approximation. A completed trip replaces that value with the integrated fuel divided by total descent time.

**Extra drag** means the requested sink and deceleration would require less than modeled idle power using the configured polar. An airplane can dissipate energy through propeller drag, gear or flap configuration, or a different speed or rate schedule. The model cannot determine which configuration is available or appropriate. The [generated audit](DESCENT_AUDIT.md) counts the profiles that encounter this constraint at least once. The distance still follows the commanded schedule and the fuel calculation uses the floor. An excess-power warning likewise identifies a requested path whose power requirement exceeds the model. Manual fuel overrides retain the entered flow in either case. Climb & Trip still displays the trajectory for inspection. Cruise Optimization and Payload–Range exclude trips that exceed available power. They retain trips that need extra drag at idle and flag them in the preview.

## Envelope Arrival Lines

The independent [Envelope schedule](../src/tools/envelope.ts) uses the lower of the local Mach equivalent of a CAS target and a high-altitude Mach target. This produces the Mach-to-CAS crossover. The bands describe relative speed schedules and carry no claim of minimum or maximum achievable descent rate.

| Medium schedule | Basis |
| --- | --- |
| Boeing 737NG | [Operations manual performance planning](https://toulouse747.com/wp-content/uploads/2018/12/Boeing-B737-700-800-900-Operations-Manual.pdf), Mach 0.78, 280 kt, then 250 kt. The family baseline extends to related variants. |
| A319, A320, A321, A332, A333, A343, A388, B744, B752, B763, B77W, B788, B789 and E190 | Observed constant-CAS and Mach parameters from [OpenAP WRAP](https://github.com/junzis/openap/tree/master/openap/data/wrap). CAS is converted from m/s to knots. For example, the [A320 file](https://github.com/junzis/openap/blob/master/openap/data/wrap/a320.txt) gives 144 m/s and Mach 0.77. The [WRAP research](https://repository.tudelft.nl/file/File_985d1a97-d6f7-441d-89ca-a54e72c9bc50#page=106) describes these statistical profiles. Variants sharing a code or model inherit the same observations. |
| ERJ | A comparison schedule of 270 kt and Mach 0.74 keeps the fuel-conservation climb Mach from controlling arrivals. |
| GA scenario profiles | The three Piper references above, otherwise the greater of 1.4 times reference stall speed or 88% of the cruise-speed scale. [The adapter](../src/tools/aircraft.ts) derives the scale from the reference cruise or a power and parasite-drag balance. The independent chart uses catalog values even if the trip scenario has a different engine. |
| Other piston or turboprop entries | 78% of the profile speed boundary, constrained by MMO where available. |
| Other jets | 85% of the speed boundary up to 290 kt, or 310 kt for the widebody group. The high-altitude target uses the catalog cruise Mach when available, otherwise the reference climb Mach. |
| Concorde | A dedicated transition from 330 to 250 kt between 15,000 and 10,000 ft, constrained by speed, Mach and thermal boundaries. See [Concorde](FLIGHT_TOOLS.md#concorde). |

The generated upper and lower examples vary CAS by 10 kt for pistons, 15 kt for turboprops and 25 kt for jets. Mach varies by 0.025 for pistons and 0.035 for the other groups. The low-altitude target transitions to at most 250 kt from 12,000 to 10,000 ft. Medium terminal speed trends toward 1.3 times landing reference stall speed with ±6% for the other two schedules. The taper starts at 3,000 ft for pistons, 5,000 ft for turboprops and 10,000 ft for jets. This chart assumes a sea-level endpoint. Each point is confined to the selected aircraft envelope.

## Validation Scope

The tests exercise both supplied and computed targets, energy and distance budgets, independent elevations, zero and partial descents, manual inputs and transfers to each speed axis. They also check the six generated curves for every selectable envelope. The separate audit exercises every shaft-powered stock configuration at 300 NM, retrying 80 NM when fuel is insufficient. Repeating the same calculation verifies consistency, not observed flight accuracy. For a new installation, useful independent validation data include weight, pressure altitude, SAT, indicated-to-calibrated correction, power, mixture, configuration, elapsed time, air distance and fuel burned between two known altitudes.
