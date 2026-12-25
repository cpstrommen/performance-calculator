# Propulsion

Open `#propulsion` to inspect the installed engine and propeller. The aircraft, engine, propeller, controls, atmosphere, loading and cruise objective are the same scenario used in Performance, Climb & Trip and Weight & Balance. A change to those inputs takes effect immediately. There is no second copy to synchronize.

## Compare Two Installations

1. Select a reference aircraft and set the cruise altitude, mixture and objective. **Pin comparison** saves the current inputs, including the propeller geometry and engine controls.
2. Select another engine or propeller. **Compare with** adds the pinned engine limit and propeller curve to the two charts. Each snapshot keeps its own altitude, weather and controls. For a comparison at the same condition, leave those inputs unchanged. The plots compare one engine or one propeller even on a twin.
3. Use **Cruise power** to request a fraction of rated shaft power. Moving the slider switches to a selected percentage and retains an active best-thrust search. **Best thrust** searches feasible pitch and RPM combinations at that request for adjustable propellers. **Max cruise** returns to the maximum continuous objective. Mixture, rpm, torque and blade stops can prevent a request from being delivered.
4. Open **Compare Propellers** to rank the options that solve at the current operating point. Sort by cruise TAS, efficiency, fuel flow or tip Mach. **Use** loads the same defaults used for the row, including diameter, pitch, reduction ratio and RPM settings. Custom changes can make a current propeller differ from its default row. The underlying filter tests for numerical equilibrium only. It cannot establish installation compatibility.
5. Open **Performance** to review the resulting aircraft totals or **Climb & Trip** to integrate the mission using the new installation. The climb model still evaluates available climb power. The descent uses its own speed and energy balance. Changing cruise power does not impose that setting throughout the trip.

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

The same **Engine Swap Moment Change** panel appears in Propulsion and Weight & Balance. An engine's listed dry weight excludes installation-dependent items. Selecting an engine leaves aircraft empty mass and CG alone. Enter the removed and new complete assemblies using the same datum, including both installations on a twin. The two solve modes use the same mass and moment balance.

- **Solve for assembly arm** finds the replacement assembly arm required to achieve the target aircraft empty CG.
- **Solve for empty CG** accepts a known replacement arm. It subtracts the old assembly moment, adds the new assembly moment and divides by the new empty mass.

**Apply new empty weight & CG** updates the shared scenario. Repeat edits use the original baseline to avoid counting a replacement twice. **Restore original empty weight & CG** reverses the application during the current editing session. The applied weight and CG are included in scenario saves, pins and exports. The assembly working inputs, restore baseline, chart selections and inspection speed are temporary. Pin or export the original scenario before making changes if you need to recover it after a reload.
