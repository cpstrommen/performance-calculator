import { test, expect } from "@playwright/test";
test("a cruise cell preserves governed RPM when leaving manifold pressure mode", async ({
  page,
}) => {
  await page.goto("./#performance");
  const field = (name: string) => page.getByLabel(name, { exact: true });
  if (!(await field("Airframe").isVisible()))
    await page.locator(".scenario-shell > summary").click();
  await field("Airframe").selectOption("c172s");
  await expect(field("Propeller control")).toHaveValue("fixed");
  await field("Objective").selectOption("controls");
  await field("Engine RPM").fill("2350");
  await expect(field("Propeller control")).toBeDisabled();
  await page.locator(".optimizer button[title^='6,000 ft · 60.0%']").click();
  await expect(field("Objective")).toHaveValue("selected");
  await expect(field("Propeller control")).toBeEnabled();
  await expect(field("Propeller control")).toHaveValue("constant-speed");
  await expect(field("Governor RPM")).toHaveValue("2350");
  await page.getByRole("button", { name: "Climb & Trip", exact: true }).click();
  await expect(page.locator("#runways")).toContainText("Physics model");
});

test("apply a cruise cell on click and switch to the same aerodynamic condition", async ({
  page,
}) => {
  await page.goto("./#performance");
  const sweep = page.locator(".optimizer");
  await expect(sweep).toHaveAttribute("open", "");
  await expect(sweep.getByLabel("To MSL")).toHaveValue("25000");
  await expect(sweep.locator("thead th")).toHaveText([
    "ft",
    ...Array.from({ length: 17 }, (_, i) => 20 + i * 5 + "%"),
  ]);
  const cell = sweep.locator("button[title^='6,000 ft · 60.0%']");
  await expect(cell).toHaveAttribute("title", /nm\/US gal/);
  await cell.click();
  await expect(page.getByLabel("Cruise altitude", { exact: true })).toHaveValue(
    "6000",
  );
  await expect(page.getByLabel("Requested power", { exact: true })).toHaveValue(
    "60",
  );
  await sweep.getByText("Refine Altitude").click();
  await expect(sweep.getByLabel("To MSL")).toHaveValue("9000");
  await sweep.getByText("Reset Altitude Range").click();
  await expect(sweep.getByLabel("To MSL")).toHaveValue("25000");
  await cell.click();

  await expect(page.locator(".hero-sub")).toContainText("6,000 ft MSL");
  await expect(page.locator(".hero-sub")).toContainText("60.0% requested");
  await sweep.getByLabel("Vary Altitude", { exact: true }).uncheck();
  await sweep.getByLabel("Vary Power", { exact: true }).uncheck();
  await expect(sweep.locator("tbody button")).toHaveCount(1);
  const efficiency = sweep.locator("tbody button");
  const perGallon = Number(await efficiency.textContent());
  await page.getByRole("button", { name: "Metric", exact: true }).click();
  await expect(efficiency).toHaveAttribute("title", /nm\/L/);
  expect(
    Math.abs(Number(await efficiency.textContent()) - perGallon / 3.785411784),
  ).toBeLessThan(0.01);
  await page.getByRole("button", { name: "Aviation", exact: true }).click();
  await sweep
    .getByLabel("Optimization goal", { exact: true })
    .selectOption("tripTime");
  await expect(sweep.locator("tbody button")).toHaveCount(1);
  await expect(sweep.locator(".sweep-preview")).toContainText("Trip Time");
  await page.getByRole("button", { name: "Aerodynamics", exact: true }).click();
  await expect(page.locator(".aero-view .badge")).toContainText("6,000 ft");
  await page.getByLabel("Polar chart").selectOption("polar");
  await expect(page.locator(".aero-view .plot-card .chart")).toContainText(
    "Drag coefficient",
  );
  await expect(page.getByLabel("Bank angle")).toBeVisible();
  await page.getByRole("button", { name: "Performance", exact: true }).click();
  await expect(page.locator(".aero-view")).toHaveCount(0);
  await expect(page.getByLabel("Bank angle")).toHaveCount(0);
});
test("inspect the propeller map and preserve the active diameter", async ({
  page,
}) => {
  await page.goto("./#propulsion");
  const panel = page.locator(".advanced-prop");
  await panel.locator("summary").click();
  await panel.getByLabel("Propeller analysis chart").selectOption("mach");
  await expect(panel.locator(".chart")).toContainText("Mach");
  await panel.getByLabel("Shaft height in ground attitude").fill("42");
  await expect(panel).toContainText("6.00in");
  await panel.getByLabel("Propeller analysis chart").selectOption("diameter");
  await expect(panel.locator(".chart")).toContainText("Static thrust");
});
test("use independent E6B groups and convert units without changing the air-data solution", async ({
  page,
}) => {
  await page.goto("./#calculator");
  const panel = page.locator(".e6b");
  await panel.getByText("Wind & Navigation").click();
  await panel.getByLabel("Wind speed").fill("0");
  await expect(panel).toContainText("120.0kt");
  await page.getByRole("button", { name: "Metric", exact: true }).click();
  await expect(panel).toContainText("222.2km/h");
  await panel.getByText("Vertical Planning").click();
  await panel.getByText("Use Wind Triangle Groundspeed").click();
  await expect(panel.getByLabel("Groundspeed", { exact: true })).toHaveValue(
    "222.24",
  );
  await page.getByRole("button", { name: "Envelope", exact: true }).click();
  await expect(panel).toHaveCount(0);
});
test("a twin shares its engine and airframe across the analysis charts", async ({
  page,
}) => {
  await page.goto("./#performance");
  await expect(page.locator(".twin-performance")).toHaveCount(0);
  const panel = page.locator(".scenario-shell");
  if (!(await page.getByLabel("Airframe", { exact: true }).isVisible()))
    await panel.locator(":scope > summary").click();
  await page.getByLabel("Airframe", { exact: true }).selectOption("g58");
  const twin = page.locator(".twin-performance");
  await expect(twin).toBeVisible();
  const before = await twin.locator(".metric-value").first().textContent();
  await twin.getByLabel("Failed propeller").selectOption("Windmilling");
  await expect(twin.locator(".metric-value").first()).not.toHaveText(before!);
  await twin.getByLabel("Engine-out chart").selectOption("mass");
  await expect(twin.locator("svg")).toHaveAttribute("aria-label", /Weight/);
  await page.getByRole("button", { name: "Aerodynamics", exact: true }).click();
  await page.getByLabel("Maneuver chart").selectOption("power");
  await expect(
    page.locator("svg[aria-label^='Specific excess power']:not(.energy-map)"),
  ).toHaveCount(1);

  await expect(page.locator(".energy-map")).toBeVisible();
  await page.getByLabel("VC · EAS").fill("150");
  await page.getByLabel("VD · EAS").fill("170");
  await expect(page.locator(".aero-view")).not.toContainText("VD must exceed");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
test("payload preview survives the trip handoff and applies only the chosen loads", async ({
  page,
}) => {
  await page.goto("./#loading");
  const p = page.locator("#payload");
  await p.getByText("Calculate Payload–Range").click();
  await expect(p.getByText("Search Complete")).toBeVisible({ timeout: 30000 });
  await p.locator("tbody tr").first().getByRole("button").last().click();
  const selected = await p
    .locator(".metric")
    .filter({ hasText: "Selected Payload" })
    .textContent();
  await p.getByText("View Trip & Runways").click();
  await expect(page).toHaveURL(/#mission$/);
  await expect(
    p.locator(".metric").filter({ hasText: "Selected Payload" }),
  ).toHaveText(selected!);
  await page.getByLabel("Takeoff runway", { exact: true }).fill("400");
  await expect(page.locator("#runways")).toContainText("Shortfall");
  await p.getByText("Adjust Payload & Range").click();
  await expect(page).toHaveURL(/#loading$/);
  await expect(page.locator("#runways")).toContainText("Shortfall");
  await p.getByText("Apply Load & Fuel").click();
  await expect(p.locator("tbody")).toHaveCount(0);
  await expect(
    p.locator(".metric").filter({ hasText: "Current Payload" }),
  ).toContainText("420.0");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
test("the runway source changes with installation, and weather levels persist", async ({
  page,
}) => {
  await page.goto("./#mission");
  if (!(await page.getByLabel("Airframe", { exact: true }).isVisible()))
    await page.locator(".scenario-shell > summary").click();
  await page.getByLabel("Airframe", { exact: true }).selectOption("c172s");
  await expect(page.locator("#runways")).toContainText("C172S POH");
  const runway = page.locator("#runways");
  await runway.getByText("Runway Sensitivity").click();
  await expect(runway.locator("svg")).toHaveAttribute(
    "aria-label",
    /Density altitude/,
  );
  await runway.getByLabel("Runway sensitivity axis").selectOption("weight");
  await expect(runway.locator("svg")).toHaveAttribute("aria-label", /Weight/);
  await runway.getByText("Runway Sensitivity").click();
  await page.getByLabel("Engine", { exact: true }).selectOption("io360-a1a");
  await expect(page.locator("#runways")).toContainText("Physics model");
  await page.locator(".weather-levels summary").click();
  await page.getByRole("button", { name: "Add level", exact: true }).click();
  await page.getByLabel("Wind 1", { exact: true }).fill("17");
  await expect(
    page.getByText("Saved on this device", { exact: true }),
  ).toHaveCount(1);
  await page.reload();
  if (!(await page.getByLabel("Airframe", { exact: true }).isVisible()))
    await page.locator(".scenario-shell > summary").click();
  await page.locator(".weather-levels summary").click();
  await expect(page.getByLabel("Wind 1", { exact: true })).toHaveValue("17");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("a range sensitivity curve stays separate and cancels when inputs change", async ({
  page,
}) => {
  await page.goto("./#loading");
  const p = page.locator("#payload");
  await p.getByLabel("Range Sensitivity").selectOption("reserve");
  await p.getByText("Calculate Payload–Range").click();
  await expect(p.getByText("Search Complete")).toBeVisible({ timeout: 25000 });
  await expect(
    p.locator("svg circle[aria-label^='Comparison']").first(),
  ).toBeVisible();
  await expect(
    p.getByRole("columnheader", { name: "Comparison Range" }),
  ).toBeVisible();
  await p.getByLabel("Compare · Fuel reserve").fill("45");
  await expect(p.locator("tbody")).toHaveCount(0);
  await expect(p.getByText("Apply Load & Fuel")).toHaveCount(0);
});
test("apply a drag change and recover the airframe polar", async ({ page }) => {
  await page.goto("./#aerodynamics");
  await page.getByText("Configuration Drag", { exact: true }).click();
  const active = page.locator(".metric").filter({ hasText: "Active CD₀" });
  const initial = await active.textContent();
  await page.getByLabel("Cooling drag").fill("15");
  await expect(active).toHaveText(initial!);
  await page.getByText("Apply Drag Change").click();
  await expect(active).not.toHaveText(initial!);
  await page.getByText("Restore Airframe Polar").click();
  await expect(active).toHaveText(initial!);
});

test("open weather from the heatmap and inspect wind at the selected level", async ({
  page,
}) => {
  await page.goto("./#performance");
  const grid = page.locator(".optimizer");
  await grid.getByRole("button", { name: "Weather Aloft" }).click();
  await page.getByRole("button", { name: "Add level", exact: true }).click();
  await page.getByLabel("Altitude 1", { exact: true }).fill("6000");
  await page.getByLabel("Wind 1", { exact: true }).fill("-18");
  await grid.locator("button[title^='6,000 ft · 60.0%']").click();
  await expect(
    grid.locator(".metric").filter({ hasText: "Along-Track Wind" }),
  ).toContainText("-18.0");
});

test("numeric drafts keep station and bank editors mounted and recover after invalid input", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./#loading");
  if (!(await page.getByLabel("Airframe", { exact: true }).isVisible()))
    await page.locator(".scenario-shell > summary").click();
  await page.getByLabel("Airframe", { exact: true }).selectOption("c172s");
  const status = page.getByTestId("loading-status");
  const pilot = page.getByLabel("Pilot weight", { exact: true });
  for (const bad of ["", "-1", "1e308"]) {
    await pilot.fill(bad);
    await expect(status).toHaveText("Complete loading inputs");
    await expect(pilot).toBeFocused();
    await pilot.fill("175");
    await expect(status).not.toHaveText("Complete loading inputs");
  }
  const arm = page.getByLabel("Pilot arm", { exact: true });
  await arm.fill("");
  await expect(arm).toHaveValue("");
  await expect(status).toHaveText("Complete loading inputs");
  await arm.fill("40");
  await expect(pilot).toHaveValue("175");
  await expect(status).not.toHaveText("Complete loading inputs");
  const baggage = page.getByLabel("Baggage area 1 weight", { exact: true });
  await baggage.fill("");
  await baggage.fill("0");
  await expect(baggage).toHaveValue("0");
  await page.getByRole("button", { name: "Aerodynamics", exact: true }).click();
  const bank = page.getByLabel("Bank angle");
  await bank.fill("");
  await expect(bank).toBeFocused();
  await bank.fill("61");
  await expect(
    page.getByText("Enter a bank angle", { exact: false }),
  ).toBeVisible();
  await bank.fill("45");
  await expect(bank).toHaveValue("45");
  await expect(page.locator("body")).not.toContainText(/NaN|Infinity/);
  expect(errors).toEqual([]);
});

test("airframe flap positions change the shared polar and envelope limit", async ({
  page,
}) => {
  await page.goto("./#performance");
  const airframe = page.getByLabel("Airframe", { exact: true });
  if (!(await airframe.isVisible()))
    await page.locator(".scenario-shell > summary").click();
  await airframe.selectOption("c172s");
  const flap = page.getByLabel("Flap position", { exact: true });
  await expect(flap.locator("option")).toHaveText([
    "Auto · Up · 0°",
    "Up · 0°",
    "10°",
    "20°",
    "30°",
  ]);
  const speed = page.locator(".hero-sub").first();
  await expect(speed).toBeVisible();
  await flap.selectOption("10");
  await expect(page.locator(".scenario-shell")).toContainText(
    "VFE 107.0 kt CAS",
  );
  await page
    .getByRole("button", { name: "View in Envelope", exact: true })
    .click();
  await expect(page.locator(".envelope-summary")).toContainText("VFE 107 KCAS");
  await page.getByRole("button", { name: "Performance", exact: true }).click();
  if (!(await airframe.isVisible()))
    await page.locator(".scenario-shell > summary").click();
  await expect(flap).toHaveValue("10");
  await airframe.selectOption("c120");
  await expect(flap).toBeDisabled();
  await expect(flap).toHaveValue("auto");
  await airframe.selectOption("pa28-181");
  await expect(flap.locator("option")).toHaveText([
    "Auto · Up · 0°",
    "Up · 0°",
    "10°",
    "25°",
    "40°",
  ]);
});
