# Propulsion

See [Advanced Propeller Analysis](ADVANCED_PERFORMANCE.md#advanced-propeller-analysis) for the optional blade, pitch, coefficient and diameter charts. The panel starts collapsed.

Open `#propulsion` to inspect the installed engine and propeller. The aircraft, engine, propeller, controls, atmosphere, loading and cruise objective are the same scenario used in Performance, Aerodynamics, Climb & Trip and Weight & Balance. A change to those inputs takes effect immediately. There is no second copy to synchronize.

## Plan an Installation

1. Choose **Airframe** in the shared setup panel. This loads the airframe's reference engine, propeller, fuel and loading. Returning to the stock engine restores its airframe propeller when a cruise solution exists.
2. Choose **Engine**, then **Propeller**. An engine change starts with the engine's preferred propeller or a matching application. Where those records are sparse, the selector uses propeller defaults from other catalog airframes with the same engine, then the selected airframe's reference and other solvable choices. Counts reflect the catalog, not real fleet usage. You can select any propeller with a numerical solution. An airframe or engine change resets the selection. Other input changes retain it.
3. In **Propulsion**, set **Cruise power** and **Cruise altitude**. The altitude slider, sidebar numeric field and altitude chart all update the same MSL altitude. The slider reaches 30,000 ft (9,144 m) MSL. The numeric field arrows change altitude by 100 ft or 100 m in the current display units. The **Governor RPM** arrows change speed by 10 rpm. Moving the power slider requests a percentage of rated shaft power. Coming from RPM and manifold pressure, it preserves the active governor and RPM even if the catalog propeller normally uses fixed pitch. **Best thrust** searches feasible pitch and RPM combinations for the selected adjustable propeller. **Max cruise** returns to the maximum continuous objective. Mixture, RPM, torque and blade stops can limit delivered power.
4. Expand **Optimize Propeller**. Rank the modeled solutions by cruise TAS, efficiency, fuel flow or tip Mach. **Use best** applies the first candidate within the known VNE and flap speed limits. When it is already active the control reads **Best selected**. Results above VNE or the selected VFE appear last and remain individually selectable. **Use** loads the row's catalog geometry and governor settings, including diameter, pitch, reduction ratio and RPM. The rankings describe the selected operating condition. Verify hardware compatibility separately.
5. Open **Performance** for cruise totals and altitude optimization. **Aerodynamics** shows the drag polar and excess power for the same installation. **Climb & Trip** integrates the mission. Climb uses available climb power and descent has its own speed and energy balance. The cruise objective applies to the cruise segment.
6. In **Weight & Balance**, review the assembly inputs and apply the mass and moment change. Revisit any planning tab to see the updated results. A change in equipment refreshes the proposed replacement. The applied empty weight and CG remain in force until you apply a new change or restore the original.

## Reading the Charts

**Engine vs Altitude** shows the modeled upper power limit and the scheduled request after applying the current controls. The scheduled curve precedes propeller absorption. Fuel flow uses the same two levels with the selected fuel coefficient and installed engine schedule. The manifold pressure option is available for piston engines. The plotted altitude is MSL and the engine calculation uses local atmospheric conditions. Selecting a point sets scenario altitude to the nearest 100 display units, bounded below by departure elevation. Use the sidebar for exact values.

**Propeller vs TAS** runs the blade model at the scenario altitude and a series of inflow speeds. The initial marker follows the solved cruise speed. Click the plot or enter **Inspect TAS** to evaluate another speed without moving the aircraft's actual cruise point. **Static** sets zero forward speed. **Cruise** restores tracking. A valid shaft model can be inspected even if aircraft drag prevents a cruise solution. A single-point manual power or fuel override disables both sweeps until cleared. The turbojet entry has no shaft-driven propeller model.

The range and endurance objectives select a cruise power fraction by solving the aircraft equilibrium. Sweeps hold that fraction while varying one independent input. For **Max cruise** the scheduled power instead follows local capability and the mixture limit. With RPM and manifold pressure controls, the local manifold pressure limit constrains the request. At best thrust the blade settings can change along the speed sweep. A point along this curve need not satisfy aircraft lift and drag equilibrium.

## Operating Point

The top summary gives whole-aircraft shaft power, thrust and fuel flow at cruise. The inspector reports one installation at the probe speed. The same [power schedule](../src/core/performance.ts) and [blade solver](../src/core/propeller.ts) drive both. The [derived quantities](../src/core/propulsion.ts) use SI internally.

Let `n` be propeller revolutions per second, `D` diameter, `V` true airspeed, `ρ` density, `a` local sound speed, `T` thrust, `P` absorbed shaft power and `R` the shaft-to-propeller speed ratio. The coefficient definitions follow [MIT's propeller performance notes](https://web.mit.edu/course/16/16.unified/www/FALL/thermodynamics/notes/node86.html). [NASA's propeller thrust overview](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/propeller-thrust/) describes the idealized flow and disk model.

| Quantity | Calculation |
| --- | --- |
| Propeller torque | `P / (2πn)` |
| Engine or output shaft torque | `P / (2πnR)`, assuming a lossless drive |
| Advance ratio | `J = V / (nD)` |
| Thrust coefficient | `CT = T / (ρ n² D⁴)` |
| Power coefficient | `CP = P / (ρ n³ D⁵)` |
| Thrust power | `T V` |
| Propulsive efficiency | `T V / P = J CT / CP` for positive absorbed power |
| Helical tip Mach | `sqrt((π D n)² + V²) / a` |
| Disk loading | `T / (π D² / 4)` |
| Effective BSFC | Fuel mass rate divided by absorbed power, undefined at zero power |

Static thrust can be positive even though thrust power and propulsive efficiency are zero. The tip speed calculation omits local induced velocity. The coefficients describe the modeled operating point, including thrust scaling and efficiency limits. Commercial propeller names identify reference geometry. The generic blade sections and aerodynamic coefficients do not supply measured performance maps for those products. See the [model assumptions](../data/METHODS.md#propeller-controls-and-blade-element-model) for the limitations of the blade and engine models.

## Installation and Loading

Open **Engine Swap Moment Change** in Weight & Balance. An engine's listed dry weight excludes installation-dependent items. Selecting an engine leaves aircraft empty mass and CG alone. Enter the removed and new complete assemblies using the same datum, including both installations on a twin. The two solve modes use the same mass and moment balance.

- **Solve for empty CG** opens by default. Enter **New assembly mounting arm** as the signed longitudinal distance from the aircraft datum to the complete replacement assembly's center of gravity. Positive values are aft. The automatic value starts at the removed assembly's CG arm so you can first see the effect of changing weight alone. Type a measured value or use the arrows to adjust by 0.1 in or 0.1 cm.
- **Match original CG** fills in the arm that preserves the original aircraft empty CG with the proposed weight. You can adjust the result before applying it. **Use auto** returns the arm to the removed assembly's station.
- **Solve for assembly arm** lets you enter a different target empty CG. The diagram reports the required new arm. Switching back to **Solve for empty CG** brings that arm into the editable field.

The circles on the schematic mark the original and replacement assemblies. The quartered circles mark the aircraft empty CG for each configuration. All four positions share a longitudinal scale. The upper and lower markers are separated vertically for legibility. **Mounting Arm Change** is the new assembly arm minus the removed arm. **Aircraft CG Shift** is the new aircraft empty CG minus the original empty CG. Both outputs use a positive sign for aft movement and a negative sign for forward movement.

The calculation uses the assembly CG as the arm for its weight. The physical firewall, attachment points and engine flange can all lie at different stations. Determining their positions requires the assembly geometry.

**Apply new empty weight & CG** updates the shared setup. Repeat edits use the original baseline to avoid counting a replacement twice. **Restore original empty weight & CG** reverses the application. The autosave and exported file include that baseline and the applied inputs, so you can restore them after a page reload. Older files start with their saved empty weight and CG as the baseline. Directly editing either of those values in the sidebar establishes a new baseline. Changes to the assembly form that have not been applied are temporary.

### Automatic Assembly Inputs

The [installation model](../src/core/installation.ts) fills in the removed weight, removed CG arm and replacement weight. You can edit each independently. **Use auto** returns just that field to the model. Changing the engine, propeller or diameter clears manual replacement measurements. The original assembly still uses the airframe's stock engine, propeller and catalog diameter. Changing the airframe resets both.

These inputs support preliminary comparisons. For an actual installation, use the equipment list, measured installed weights and moments, and drawings referenced to the aircraft datum. The [FAA Weight & Balance Handbook](https://www.faa.gov/sites/faa.gov/files/2023-09/Weight_Balance_Handbook.pdf#page=62) describes recording additions and removals with signed arms. An arm forward of the datum is negative.

- **Engine.** Use the catalog dry mass when present. Otherwise use a representative family mass. The [Lycoming 360 series manual](https://www.lycoming.com/sites/default/files/attachments/O-HO-IO-HIO-AIO%2520%2526%2520TIO-360%2520Oper%2520Manual%252060297-12.pdf#page=27) supplies the 324 lb IO-360-A1A and 290 lb O-360-A1A anchors. Other suffixes and families use approximate class values unless the catalog gives a mass. The PT6 fallback scales from 143 kg at 680 hp by 0.075 kg/hp. An unmatched piston entry falls back to 100 lb plus 1.1 lb per rated hp.
- **Installed items.** Add 15% of engine mass for the mount, accessories, exhaust, fluids and other installation hardware. The Rotax allowance is 25% to include external systems. These fixed percentages are engineering assumptions. Actual equipment supplied with a dry engine varies.
- **Propeller.** The 58.5 lb aluminum reference follows the C hub example in [Hartzell Manual 193](https://hartzellprop.com/EXP-AIRCRAFT/Man-193-Vol-03.pdf#page=21). The 72-inch Whirl Wind 300 reference uses the manufacturer's [36 lb system weight](https://whirlwindpropellers.com/aircraft/300-series-propellers/) including spinner. The two published weights cover different hardware. Other propeller masses are class assumptions. The fixed-pitch fallback scales 34 lb at 72 inches by diameter squared. Changing diameter from the catalog value keeps 35% of the mass fixed for the hub and scales the remaining 65% by the squared diameter ratio. Jet installations have zero propeller mass.
- **Assembly weight.** Add installed engine and propeller mass. Multiply by engine count for the combined weight of a symmetric twin. A twin's longitudinal arm stays the same as that of one nacelle.
- **Removed CG arm.** The catalog lacks measured assembly stations. The model starts at the airframe's default empty CG, one quarter of the distance from the forward to aft limit at the first envelope vertex. It places the installed engine 1.05 mean geometric chords forward on a tractor single or 0.55 on a twin, with chord equal to wing area divided by span. The aft-mounted jet uses one chord aft. Place the propeller a further 0.30 propeller diameters forward and take the mass-weighted mean of those two arms. These distances are geometric assumptions. The result stays in the airframe's datum system and remains independent of loading, manual empty CG corrections and replacement selections.

For example, the RV-7 reference starts with 324 × 1.15 + 58.5 = 431.1 lb per assembly. Selecting the 72-inch Whirl Wind 300 with the same engine changes the proposed assembly to 408.6 lb. The 22.5 lb difference affects the aircraft only when applied. Use consistent component boundaries when replacing these defaults with measured data.
