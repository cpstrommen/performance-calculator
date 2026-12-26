import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import required from "../../data/catalog-requirements.json" with { type: "json" };

async function scenarioPanel(page: Page) {
  if (!(await page.getByLabel("Airframe").isVisible())) {
    await page.locator(".scenario-shell > summary").click();
  }
}
async function view(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Calculator views" })
    .getByRole("button", { name: new RegExp(name) })
    .click();
}
test.beforeEach(async ({ page }) => {
  await page.goto("");
  await expect(
    page.getByRole("heading", { name: "AERFEC", exact: true }),
  ).toBeVisible();
});

test("calculates live, switches display units without changing the scenario, and works offline after load", async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const original = await page.getByTestId("true-airspeed").innerText();
  await scenarioPanel(page);
  await page.getByLabel("Cruise altitude", { exact: true }).fill("12000");
  await expect(page.getByTestId("true-airspeed")).not.toHaveText(original);
  await page.getByRole("button", { name: "Metric", exact: true }).click();
  await expect(page.getByLabel("Cruise altitude", { exact: true })).toHaveValue(
    "3657.6",
  );
  await page.getByRole("button", { name: "Aviation", exact: true }).click();
  await expect(page.getByLabel("Cruise altitude", { exact: true })).toHaveValue(
    "12000",
  );
  await context.setOffline(true);
  await page.getByLabel("Cruise altitude", { exact: true }).fill("6000");
  await expect(page.getByTestId("true-airspeed")).not.toContainText("—");
  await context.setOffline(false);
  expect(errors).toEqual([]);
});

test("every scoped aircraft profile produces a reference scenario", async ({
  page,
}) => {
  await scenarioPanel(page);
  const ids = await page
    .getByLabel("Airframe")
    .locator("option")
    .evaluateAll((options) =>
      options.map((o) => (o as HTMLOptionElement).value),
    );
  expect(ids.length).toBe(Object.values(required.aircraft).flat().length);
  test.setTimeout(180000);
  for (const id of ids) {
    await page.getByLabel("Airframe").selectOption(id);
    if (id === "subsonex")
      await expect(
        page.getByText(/A turbojet thrust solver is not implemented/),
      ).toBeVisible();
    else await expect(page.getByTestId("true-airspeed")).not.toContainText("—");
    await expect(page.getByRole("alert")).toHaveCount(0);
  }
});

test("keeps Datasets at the right edge of the ordered view tabs", async ({
  page,
}) => {
  const nav = page.getByRole("navigation", { name: "Calculator views" });
  const buttons = nav.getByRole("button");
  await expect(buttons).toHaveText([
    "Envelope",
    "Icing",
    "Calculators",
    "Propulsion",
    "Performance",
    "Aerodynamics",
    "Climb & Trip",
    "Weight & Balance",
    "Datasets",
  ]);
  const datasets = buttons.last();
  const bounds = await nav.boundingBox();
  const first = await buttons.first().boundingBox();
  const last = await datasets.boundingBox();
  expect(first!.y).toBe(last!.y);
  expect(first!.x - bounds!.x).toBeLessThan(24);
  expect(bounds!.x + bounds!.width - last!.x - last!.width).toBeLessThan(24);
  await view(page, "Calculators");
  await expect(datasets).toBeInViewport({ ratio: 1 });
  await datasets.click();
  await expect(page).toHaveURL(/#data$/);
  await page.reload();
  await expect(datasets).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("heading", { name: "Datasets", exact: true }),
  ).toBeVisible();
});

test("searches the full catalog, exposes gap treatments, and reports held-out references", async ({
  page,
}) => {
  await view(page, "Datasets");
  await page.getByLabel("Search research catalog").fill("Maule");
  await expect(page.locator(".research-table tbody tr").first()).toContainText(
    "Maule",
  );
  await page.getByLabel("Filter research status").selectOption("Missing");
  await expect(page.locator(".pagination")).toContainText("matching records");
  await page
    .getByRole("button", { name: "Gap treatments", exact: true })
    .click();
  await expect(page.locator(".gap-list > details")).toHaveCount(27);
  const runwayGap = page
    .locator(".gap-list > details")
    .filter({ hasText: "Takeoff/landing corrected performance" });
  await runwayGap.locator("summary").click();
  await expect(runwayGap).toContainText("152, 172R and 172S");
  await expect(runwayGap).toContainText("ground forces");
  await page.locator(".gap-list summary").first().click();
  await expect(page.locator(".gap-list > details").first()).toContainText(
    "Still needed:",
  );
  await page
    .getByRole("button", { name: "Reference checks", exact: true })
    .click();
  await expect(
    page.getByText("Independent Reference Checks", { exact: true }),
  ).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(8);
});

test("integrates a mission and explains an infeasible short trip", async ({
  page,
}) => {
  await view(page, "Climb & Trip");
  await expect(
    page.getByRole("img", { name: /Altitude.*Elapsed flight time/ }),
  ).toBeVisible();
  await expect(page.getByText("Flight Time", { exact: true })).toBeVisible();
  await page.getByLabel("Trip distance", { exact: true }).fill("1");
  await expect(
    page.getByRole("status").filter({ hasText: "too short" }),
  ).toBeVisible();
});

test("solves and applies a replacement assembly exactly once", async ({
  page,
}) => {
  await view(page, "Weight & Balance");
  await page.getByLabel("Removed assembly weight", { exact: true }).fill("350");
  await page.getByLabel("Removed assembly CG arm", { exact: true }).fill("25");
  await page.getByLabel("New assembly weight", { exact: true }).fill("330");
  await expect(page.locator(".swap-output")).toContainText("1,094.0");
  await page
    .getByRole("button", { name: "Apply new empty weight & CG", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Applied to scenario", exact: true }),
  ).toBeDisabled();
  await expect(page.locator(".swap-output")).toContainText("1,094.0");
  await expect(
    page.getByLabel("Aircraft empty weight", { exact: true }),
  ).toHaveValue("1094");
});

test("exports and imports versioned SI scenarios; bad imports preserve current inputs", async ({
  page,
}) => {
  await scenarioPanel(page);
  await page.getByLabel("Cruise altitude", { exact: true }).fill("9000");
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export scenario/ }).click();
  const download = await downloadEvent;
  const contents = await readFile((await download.path())!, "utf8");
  const value = JSON.parse(contents);
  expect(value.schemaVersion).toBe(2);
  expect(value.scenario.altitudeM).toBeCloseTo(2743.2, 6);
  await page.getByLabel("Cruise altitude", { exact: true }).fill("4000");
  await page.locator("input[type=file]").setInputFiles({
    name: "scenario.json",
    mimeType: "application/json",
    buffer: Buffer.from(contents),
  });
  await expect(page.getByLabel("Cruise altitude", { exact: true })).toHaveValue(
    "9000",
  );
  await page.locator("input[type=file]").setInputFiles({
    name: "stale.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ ...value, modelVersion: "old" })),
  });
  await expect(page.getByRole("status")).toContainText("Import failed");
  await expect(page.getByLabel("Cruise altitude", { exact: true })).toHaveValue(
    "9000",
  );
});

test("restores one setup without naming, filter or comparison controls", async ({
  page,
}) => {
  await scenarioPanel(page);
  await page.getByLabel("Cruise altitude", { exact: true }).fill("7000");
  await expect(
    page.getByRole("button", { name: /Pin comparison/ }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Scenario name")).toHaveCount(0);
  await expect(
    page.locator('.scenario-panel input[type="search"]'),
  ).toHaveCount(0);
  await expect(page.locator(".autosave")).toHaveText("Saved on this device");
  await page.reload();
  await scenarioPanel(page);
  await expect(page.getByLabel("Cruise altitude", { exact: true })).toHaveValue(
    "7000",
  );
  await expect(
    page.getByText("Pinned Comparisons", { exact: true }),
  ).toHaveCount(0);
});

test("handles empty numeric inputs without drawing invalid SVG values", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await scenarioPanel(page);
  await page.getByLabel("Cruise altitude", { exact: true }).fill("");
  await expect(page.getByRole("alert")).toContainText("Complete");
  await expect(page.getByTestId("true-airspeed")).toContainText("—");
  await view(page, "Weight & Balance");
  await expect(page.locator('svg [d*="NaN"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("supplies turbine power and fuel defaults and supports optional operating overrides", async ({
  page,
}) => {
  await scenarioPanel(page);
  await page.getByLabel("Engine", { exact: true }).selectOption("pt6a27");
  await expect(page.getByTestId("true-airspeed")).not.toContainText("—");
  await page
    .locator("summary")
    .filter({ hasText: "Model Parameters & Overrides" })
    .click();
  await page
    .getByLabel("Entered shaft power (optional)", { exact: true })
    .fill("100");
  await page
    .getByLabel("Entered fuel flow (optional)", { exact: true })
    .fill("20");
  await expect(page.getByTestId("true-airspeed")).not.toContainText("—");
  await page.getByLabel("Engine", { exact: true }).selectOption("tj100");
  await expect(
    page.getByLabel("Propeller efficiency scale", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByLabel("Entered shaft power (optional)", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText(/A turbojet thrust solver is not implemented/),
  ).toBeVisible();
});

test("has no horizontal overflow and captures the initial layout", async ({
  page,
}, info) => {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > innerWidth + 1,
  );
  expect(overflow).toBe(false);
  await page.screenshot({
    path: `/tmp/aerfec-${info.project.name}.png`,
    fullPage: true,
  });
});

test("changes governed RPM and manual pitch in the live solution and saves propeller controls", async ({
  page,
}) => {
  await scenarioPanel(page);
  await expect(
    page.getByLabel("Propeller control", { exact: true }),
  ).toHaveValue("constant-speed");
  const before = await page.getByTestId("propeller-results").innerText();
  await page.getByLabel("Governor RPM", { exact: true }).fill("2200");
  await expect(page.getByTestId("propeller-results")).not.toHaveText(before);
  await expect(page.getByTestId("propeller-results")).toContainText("2,200");
  await page
    .getByLabel("Propeller control", { exact: true })
    .selectOption("variable-pitch");
  await page
    .getByLabel("Blade pitch at 75% radius", { exact: true })
    .fill("30");
  const pitch30 = await page.getByTestId("propeller-results").innerText();
  await page
    .getByLabel("Blade pitch at 75% radius", { exact: true })
    .fill("33");
  await expect(page.getByTestId("propeller-results")).not.toHaveText(pitch30);
  await expect(page.locator(".autosave")).toHaveText("Saved on this device");
  await page.reload();
  await scenarioPanel(page);
  await expect(
    page.getByLabel("Propeller control", { exact: true }),
  ).toHaveValue("variable-pitch");
  await expect(
    page.getByLabel("Blade pitch at 75% radius", { exact: true }),
  ).toHaveValue("33");
});

test("groups the expanded engine catalog and gives every shaft engine a working default", async ({
  page,
}) => {
  test.setTimeout(180000);
  await scenarioPanel(page);
  const select = page.getByLabel("Engine", { exact: true });
  await expect(select.locator("optgroup")).toHaveCount(5);
  const ids = await select
    .locator("option")
    .evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value));
  expect(ids.length).toBe(required.engines.length);
  for (const id of ids.filter((id) => id !== "tj100")) {
    await select.selectOption(id);
    await expect(page.getByTestId("true-airspeed")).not.toContainText("—");
    await expect(page.locator("body")).not.toContainText(
      "Enter operating-point",
    );
  }
});

test("offers propellers that solve at the current condition without hardware compatibility gating", async ({
  page,
}) => {
  await scenarioPanel(page);
  await page.getByLabel("Engine", { exact: true }).selectOption("aerovee");
  const select = page.getByLabel("Propeller", { exact: true });
  const ids = await select
    .locator("option:not([disabled])")
    .evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value));
  expect(ids.length).toBeGreaterThan(0);
  expect(ids.length).toBeLessThan(29);
  for (const id of ids) {
    await select.selectOption(id);
    await expect(page.getByTestId("true-airspeed")).not.toContainText("—");
  }
  await page.getByLabel("Engine", { exact: true }).selectOption("rotax912s");
  await expect(
    select.locator("option:not([disabled])").first(),
  ).toHaveAttribute("value", "airmaster-332");
});

test("plots TAS against power setting and uses the AERFEC identity", async ({
  page,
}) => {
  await expect(page).toHaveTitle(
    "AERFEC — Aircraft Efficiency, Range, and Flight Envelope Calculator",
  );
  await expect(
    page.getByRole("img", {
      name: "True airspeed (kt) versus Requested power (% rated)",
    }),
  ).toBeVisible();
  await expect(page.locator(".brand img")).toHaveAttribute(
    "src",
    `${process.env.APP_BASE || "./"}aerfec.png`,
  );
  await expect(page.locator("link[rel=icon]")).toHaveAttribute(
    "href",
    `${process.env.APP_BASE || "./"}favicon.ico`,
  );
  await expect(page.locator("link[rel=canonical]")).toHaveAttribute(
    "href",
    "https://aerfec.strommen.ch/",
  );
  await expect(
    page.getByRole("link", { name: "Calculated on strommen.ch" }),
  ).toHaveAttribute("href", "https://strommen.ch");
  const font = await page
    .locator("body")
    .evaluate((el) => getComputedStyle(el).fontFamily);
  expect(font).toContain("Geologica");
  expect(
    await page.evaluate(async () => {
      await document.fonts.ready;
      return document.fonts.check("13px Geologica");
    }),
  ).toBe(true);
  const icon = await page.request.get(
    `${process.env.APP_BASE || "./"}favicon.ico`,
  );
  expect(icon.ok()).toBe(true);
  expect((await icon.body()).subarray(0, 4)).toEqual(Buffer.from([0, 0, 1, 0]));
  for (const name of [
    "Performance",
    "Aerodynamics",
    "Climb & Trip",
    "Weight & Balance",
    "Datasets",
  ]) {
    await view(page, name);
    await expect(page.locator("body")).not.toContainText(
      /\bestimat(?:e|ed|es|ion)\b|\bhypothetical\b|manual weather|user-entered weather/i,
    );
  }
});

test("places the selected TAS on the power curve and displays actual shaft horsepower", async ({
  page,
}) => {
  await expect(
    page
      .getByText("Shaft Power", { exact: true })
      .locator("..")
      .locator(".metric-value"),
  ).toHaveText("150hp");
  const gap = await page.locator(".plot-card svg").evaluate((svg) => {
    const curve = svg.querySelector(
      'path[stroke-width="2.5"]',
    ) as SVGPathElement;
    const marker = svg.querySelector('circle[r="6"]') as SVGCircleElement;
    const x = Number(marker.getAttribute("cx")),
      y = Number(marker.getAttribute("cy"));
    let low = 0,
      high = curve.getTotalLength();
    for (let i = 0; i < 30; i++) {
      const mid = (low + high) / 2;
      if (curve.getPointAtLength(mid).x > x) high = mid;
      else low = mid;
    }
    return Math.abs(curve.getPointAtLength((low + high) / 2).y - y);
  });
  expect(gap).toBeLessThan(1);
});

test("uses Imperial mph, miles, Fahrenheit and US gallons without changing SI inputs", async ({
  page,
}) => {
  await scenarioPanel(page);
  await page.getByRole("button", { name: "Imperial", exact: true }).click();
  await expect(
    page.getByLabel("Surface temperature", { exact: true }),
  ).toHaveValue("59");
  await expect(page.getByLabel("Cruise altitude", { exact: true })).toHaveValue(
    "8000",
  );
  await expect(page.getByTestId("true-airspeed")).toContainText("mph");
  await expect(page.locator(".hero-stats")).toContainText("Still-Air Range");
  await page.getByLabel("Surface temperature", { exact: true }).fill("68");
  await page.getByRole("button", { name: "Metric", exact: true }).click();
  await expect(
    page.getByLabel("Surface temperature", { exact: true }),
  ).toHaveValue("20");
  await expect(page.getByLabel("Cruise altitude", { exact: true })).toHaveValue(
    "2438.4",
  );
  await page.getByRole("button", { name: "Aviation", exact: true }).click();
  await expect(page.getByLabel("Cruise altitude", { exact: true })).toHaveValue(
    "8000",
  );
});

test("keeps requested power on a 20–100% axis when a fixed propeller limits delivered power", async ({
  page,
}) => {
  await scenarioPanel(page);
  await page.getByLabel("Objective", { exact: true }).selectOption("selected");
  await page.getByLabel("Engine", { exact: true }).selectOption("io390-exp119");
  await page
    .getByLabel("Propeller", { exact: true })
    .selectOption("sensenich-72-52");
  await expect(page.getByTestId("propeller-results")).toContainText(
    "RPM limit",
  );
  await expect(page.locator(".hero-sub")).toContainText("65.0% requested");
  const ticks = await page.locator(".plot-card svg text").allTextContents();
  expect(ticks).toContain("20");
  expect(ticks).toContain("100");
  await expect(page.getByTestId("true-airspeed")).not.toContainText("—");
});

test("shows turbo speeds above VNE and plots altitude with the selected power", async ({
  page,
}) => {
  await scenarioPanel(page);
  await page.getByLabel("Engine", { exact: true }).selectOption("tsio550-g");
  await page.getByLabel("Cruise altitude", { exact: true }).fill("15000");
  await expect(page.getByTestId("true-airspeed")).not.toContainText("—");
  await expect(page.getByTestId("propeller-results")).toContainText(
    "Above VNE",
  );
  await page.getByRole("button", { name: "Altitude", exact: true }).click();
  await expect(
    page.getByRole("img", { name: "True airspeed (kt) versus Altitude (ft)" }),
  ).toBeVisible();
});

test("static hosting preserves assets, subtitle and hash navigation on refresh", async ({
  page,
}) => {
  await expect(page.locator(".brand-subtitle")).toHaveText(
    "Aircraft Efficiency, Range, and Flight Envelope Calculator",
  );
  expect(
    await page
      .locator(".brand img")
      .evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0),
  ).toBe(true);
  await view(page, "Climb & Trip");
  await expect(
    page.getByRole("heading", { name: "Climb and Trip", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Climb and Trip", exact: true }),
  ).toBeVisible();
  await view(page, "Weight & Balance");
  await expect(
    page.getByRole("heading", { name: "Weight and Balance", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Weight and Balance", exact: true }),
  ).toBeVisible();
  const missing = await page.request.get(
    "assets/a-file-that-does-not-exist.js",
  );
  expect(missing.status()).toBe(404);
});

test("joins the CG limits at maximum takeoff weight", async ({ page }) => {
  await scenarioPanel(page);
  await page.getByLabel("Airframe").selectOption("m20c");
  await view(page, "Weight & Balance");
  await expect(page.locator(".chart-legend")).toHaveCount(0);
  const gaps = await page
    .locator(".chart svg")
    .first()
    .evaluate((svg) => {
      const paths = [
        ...svg.querySelectorAll('path[stroke-width="2.5"]'),
      ] as SVGPathElement[];
      const [forward, aft, top] = paths;
      const f = forward.getPointAtLength(forward.getTotalLength());
      const a = aft.getPointAtLength(aft.getTotalLength());
      const start = top.getPointAtLength(0),
        end = top.getPointAtLength(top.getTotalLength());
      return [
        Math.hypot(f.x - start.x, f.y - start.y),
        Math.hypot(a.x - end.x, a.y - end.y),
        Math.abs(start.y - end.y),
      ];
    });
  for (const gap of gaps) expect(gap).toBeLessThan(0.1);
});

test("loads PT6 constant-speed defaults after a fixed piston propeller", async ({
  page,
}) => {
  await scenarioPanel(page);
  await page
    .getByLabel("Propeller", { exact: true })
    .selectOption("sensenich-70-78");
  await page.getByLabel("Engine", { exact: true }).selectOption("pt6a27");
  await expect(page.getByLabel("Propeller", { exact: true })).toHaveValue(
    "hartzell-pt6-96",
  );
  await expect(page.getByLabel("Governor RPM", { exact: true })).toHaveValue(
    "2000",
  );
  await expect(page.getByTestId("propeller-results")).toContainText(
    "Governing",
  );
  await expect(page.getByTestId("true-airspeed")).not.toContainText("—");
});

test("keeps results and charts outside CG limits and shows the warning only on Weight and Balance", async ({
  page,
}, info) => {
  await scenarioPanel(page);
  await page
    .locator("summary")
    .filter({ hasText: "Empty Weight, CG & Occupants" })
    .click();
  const original = await page.getByTestId("true-airspeed").innerText();
  await page.getByLabel("Aircraft empty CG", { exact: true }).fill("60");
  await expect(page.getByTestId("true-airspeed")).toHaveText(original);
  await expect(
    page.locator(".plot-card svg path[stroke-width='2.5']").first(),
  ).toBeVisible();
  await expect(page.getByTestId("loading-status")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.getByRole("button", { name: "Altitude", exact: true }).click();
  await expect(
    page.locator(".plot-card svg path[stroke-width='2.5']").first(),
  ).toBeVisible();
  await view(page, "Climb & Trip");
  await expect(
    page.getByText("Flight Time", { exact: true }).locator(".."),
  ).not.toContainText("—");
  await expect(
    page.getByText(/Correct the loading|leaves the CG envelope|landing CG met/),
  ).toHaveCount(0);
  await view(page, "Weight & Balance");
  await expect(page.getByTestId("loading-status")).toHaveText(
    "Outside CG limits",
  );
  await page.screenshot({
    path: `/tmp/aerfec-cg-warning-${info.project.name}.png`,
    fullPage: true,
  });
  // This crossing is specific to the original 30-gallon loading case.
  await page.getByLabel("Planning fuel", { exact: true }).fill("30");
  await page.getByLabel("Aircraft empty CG", { exact: true }).fill("83.7");
  await expect(page.getByTestId("loading-status")).toHaveText(
    "Fuel-burn CG leaves limits",
  );
});

test("does not announce reference loading when changing or resetting aircraft", async ({
  page,
}) => {
  await scenarioPanel(page);
  await page.getByLabel("Airframe").selectOption("rv-3");
  await expect(page.locator(".message-bar")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Reset to reference example" })
    .click();
  await expect(page.locator(".message-bar")).toHaveCount(0);
});

test("shows small Mach text next to TAS and preserves it across display units", async ({
  page,
}, info) => {
  const mach = page.getByTestId("true-mach");
  await expect(mach).toHaveText(/Mach 0\.\d{3}/);
  const original = await mach.innerText();
  await expect(page.getByTestId("true-airspeed")).toContainText(original);
  expect(
    await mach.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBeLessThan(14);
  await page.getByRole("button", { name: "Metric", exact: true }).click();
  await expect(mach).toHaveText(original);
  await page.getByRole("button", { name: "Aviation", exact: true }).click();
  await page.screenshot({
    path: `/tmp/aerfec-mach-${info.project.name}.png`,
    fullPage: true,
  });
  await scenarioPanel(page);
  await page.getByLabel("Surface temperature", { exact: true }).fill("35");
  await expect(mach).not.toHaveText(original);
  await page.getByLabel("Cruise altitude", { exact: true }).fill("");
  await expect(mach).toHaveText("Mach —");
});

test("finds the RAJAY conversion and shows twin totals with per-engine controls", async ({
  page,
}) => {
  await scenarioPanel(page);
  await page
    .getByLabel("Engine", { exact: true })
    .selectOption("io360-a1a-rajay");
  await expect(page.getByLabel("Governor RPM", { exact: true })).toHaveValue(
    "2500",
  );
  await expect(page.getByTestId("true-airspeed")).not.toContainText("—");
  await page.getByLabel("Airframe").selectOption("p2006t-ng");
  await expect(page.locator(".hero-sub")).toContainText(
    "2 engines · total power and fuel",
  );
  await expect(page.getByTestId("propeller-results")).toContainText(
    "Each propeller",
  );
  await expect(page.getByTestId("true-airspeed")).not.toContainText("—");
  await view(page, "Climb & Trip");
  await expect(
    page.getByText(/Turbocharged, turbine and jet profiles remain unavailable/),
  ).toHaveCount(0);
});

test("updates planning fuel and offers independent piston controls and optimized percent power", async ({
  page,
}) => {
  await scenarioPanel(page);
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const aircraft = field("Airframe");
  const makes = await aircraft
    .locator("optgroup")
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("label")!));
  expect(makes).toEqual(
    [...makes].sort((a, b) =>
      a.localeCompare(b, "en", { sensitivity: "base" }),
    ),
  );
  await field("Planning fuel").fill("9");
  await aircraft.selectOption("rv-10");
  await expect(field("Planning fuel")).toHaveValue("60");
  await aircraft.selectOption("rv-7");
  await expect(field("Planning fuel")).toHaveValue("42");
  await field("Objective").selectOption("controls");
  await field("Engine RPM").fill("2350");
  const speed = await page.getByTestId("true-airspeed").innerText();
  await field("Manifold pressure").fill("19");
  await expect(page.getByTestId("true-airspeed")).not.toHaveText(speed);
  await expect(page.getByTestId("propeller-results")).toContainText("2,350");
  await field("Objective").selectOption("optimized");
  await field("Requested power").fill("60");
  await expect(page.getByTestId("propeller-results")).toContainText(
    "Optimized",
  );
  await expect(page.locator(".hero-sub")).toContainText("60.0% delivered");
});

test("recalculates automatic trip settings and preserves overrides", async ({
  page,
}) => {
  await scenarioPanel(page);
  await view(page, "Climb & Trip");
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const speed = field("Descent speed (TAS)"),
    flow = field("Descent fuel flow"),
    climb = field("Climb speed (EAS)");
  const before = Number(await speed.inputValue()),
    beforeFlow = Number(await flow.inputValue()),
    beforeClimb = Number(await climb.inputValue());
  await field("Descent rate").fill("750");
  expect(Number(await speed.inputValue())).toBeGreaterThan(before);
  expect(Number(await flow.inputValue())).toBeLessThan(beforeFlow);
  await speed.fill("145");
  await flow.fill("4");
  await field("Planning fuel").fill("32");
  expect(Number(await climb.inputValue())).not.toBe(beforeClimb);
  await field("Descent rate").fill("450");
  await expect(speed).toHaveValue("145");
  await expect(flow).toHaveValue("4");
  await page
    .getByRole("button", { name: "Auto Descent speed (TAS)", exact: true })
    .click();
  await expect(speed).not.toHaveValue("145");
  await page
    .getByRole("button", { name: "Auto Descent fuel flow", exact: true })
    .click();
  await expect(flow).not.toHaveValue("4");
});

test("keeps independent field elevations across units and saved sessions", async ({
  page,
}) => {
  await scenarioPanel(page);
  await view(page, "Climb & Trip");
  const dep = page.getByLabel("Dep Elev", { exact: true }),
    dest = page.getByLabel("Dest Elev", { exact: true });
  await dep.fill("1500");
  await dest.fill("2500");
  await page.getByRole("button", { name: "Metric", exact: true }).click();
  await expect(dep).toHaveValue("457.2");
  await expect(dest).toHaveValue("762");
  await dep.fill("900");
  await expect(dest).toHaveValue("762");
  await expect(
    page.getByLabel("Departure elevation", { exact: true }),
  ).toHaveValue("900");
  await expect(page.locator(".autosave")).toHaveText("Saved on this device");
  await page.reload();
  await expect(dep).toHaveValue("900");
  await expect(dest).toHaveValue("762");
  await dest.fill("5000");
  await expect(page.getByText(/Destination elevation must/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "View in Envelope" }),
  ).toBeDisabled();
});

test("keeps only the active view after opening Propulsion repeatedly", async ({
  page,
}) => {
  const nav = page.getByRole("navigation", { name: "Calculator views" });
  for (const name of [
    "Performance",
    "Aerodynamics",
    "Climb & Trip",
    "Weight & Balance",
    "Calculators",
    "Icing",
    "Envelope",
    "Datasets",
  ]) {
    await view(page, "Propulsion");
    await expect(page.locator("main .propulsion")).toHaveCount(1);
    await view(page, name);
    await expect(
      nav.getByRole("button", { name, exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await expect(page.locator("main .propulsion")).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Engine Swap Moment Change" }),
    ).toHaveCount(name === "Weight & Balance" ? 1 : 0);
  }
});

test("distinguishes the three tab categories in both themes", async ({
  page,
}) => {
  const buttons = page.getByRole("navigation").getByRole("button");
  for (let i = 0; i < 2; i++) {
    const colors = await buttons.evaluateAll((nodes) =>
      nodes.map((n) => getComputedStyle(n).backgroundColor),
    );
    expect(new Set(colors).size).toBe(3);
    expect(new Set(colors.slice(0, 3)).size).toBe(1);
    expect(new Set(colors.slice(3, 8)).size).toBe(1);
    await page.locator(".theme-toggle").click();
  }
});

test("inspects climb time and rate together across units and nonzero elevations", async ({
  page,
}) => {
  await view(page, "Climb & Trip");
  await page.getByLabel("Dep Elev", { exact: true }).fill("4200");
  const panel = page.getByRole("region", { name: "Climb profile" });
  const time = panel.getByRole("img", {
    name: /Altitude MSL .*versus Climb time/,
  });
  const rate = panel.getByRole("img", {
    name: /Climb rate .*versus Altitude MSL/,
  });
  const slider = panel.getByRole("slider", { name: "Inspect climb" });
  const output = panel.locator("output");
  await expect(output).toContainText("6,100 ft");
  await slider.fill("0");
  await expect(output).toContainText("4,200 ft");
  await expect(output).toContainText("0.00 US gal burned");
  await time.click();
  await expect(slider).not.toHaveValue("0");
  await expect(rate.locator(".chart-marker-label")).toHaveText(
    await output.locator("strong").last().innerText(),
  );
  await slider.fill("1000");
  await expect(output).toContainText("8,000 ft");
  await rate.click();
  await expect(slider).not.toHaveValue("1000");
  await expect(time.locator(".chart-marker-label")).toHaveText(
    await output.locator("strong").first().innerText(),
  );
  await slider.fill("500");
  await page.getByRole("button", { name: "Metric", exact: true }).click();
  await expect(output).toContainText("1,859 m");
  await expect(output).toContainText("m/s");
  await expect(output).toContainText("L burned");
  await page.getByLabel("Dep Elev", { exact: true }).fill("2438.4");
  await expect(panel).toHaveCount(0);
});
