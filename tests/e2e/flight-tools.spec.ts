import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

async function navigate(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Calculator views" })
    .getByRole("button", { name, exact: true })
    .click();
}
test.beforeEach(async ({ page }) => {
  await page.goto("");
});

test("independent full-width tabs share the selected aircraft without changing the performance scenario", async ({
  page,
}) => {
  const original = await page
    .getByLabel("Reference aircraft", { exact: true })
    .inputValue();
  const speed = await page.getByTestId("true-airspeed").innerText();
  await navigate(page, "Envelope");
  await expect(page.locator(".sidebar")).toHaveCount(0);
  await expect(page.locator(".workspace-toolbar")).toHaveCount(0);
  await expect(page.locator('[data-profile-kind="climb"]')).toHaveCount(3);
  await expect(page.locator('[data-profile-kind="arrival"]')).toHaveCount(3);
  await expect(page.locator(".cruise-point")).toHaveCount(5);
  await page
    .getByLabel("Aircraft make", { exact: true })
    .selectOption("Mooney");
  await expect(page.getByLabel("Aircraft model", { exact: true })).toHaveValue(
    "M20K 305 Rocket",
  );
  await expect(
    page.getByLabel("Aircraft variant", { exact: true }).locator("option"),
  ).toHaveCount(2);
  await navigate(page, "Icing");
  await expect(page.getByLabel("Aircraft model", { exact: true })).toHaveValue(
    "M20K 305 Rocket",
  );
  await expect(page.locator("[data-profile-kind]")).toHaveCount(0);
  await expect(page.locator(".cruise-point")).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("Aircraft model", { exact: true })).toHaveValue(
    "M20K 305 Rocket",
  );
  await navigate(page, "Performance");
  await expect(
    page.getByLabel("Reference aircraft", { exact: true }),
  ).toHaveValue(original);
  await expect(page.getByTestId("true-airspeed")).toHaveText(speed);
});

test("air-data calculator transfers the solved condition to both charts and preserves it on refresh", async ({
  page,
}) => {
  await navigate(page, "Calculator");
  await expect(page.locator(".sidebar")).toHaveCount(0);
  await expect(page.getByTestId("airdata-status")).toContainText("All values");
  await expect(page.getByTestId("airdata-massFlux")).toHaveAttribute(
    "data-value-kind",
    "calculated",
  );
  expect(
    Number(await page.getByTestId("airdata-ktas").inputValue()),
  ).toBeCloseTo(449.61, 1);
  await page
    .getByRole("button", { name: "Show in Envelope", exact: true })
    .click();
  await expect(
    page.getByTestId("envelope-chart").getByTestId("calculator-marker"),
  ).toBeVisible();
  await expect(page.getByLabel("Inspect Mach", { exact: true })).toHaveValue(
    "0.78",
  );
  await expect(
    page.getByLabel("Inspect pressure altitude", { exact: true }),
  ).toHaveValue("35000");
  await navigate(page, "Calculator");
  await page
    .getByRole("button", { name: "Show in Icing", exact: true })
    .click();
  await expect(
    page.getByTestId("icing-chart").getByTestId("calculator-marker"),
  ).toBeVisible();
  await expect(page.locator("[data-profile-kind]")).toHaveCount(0);
  await expect(
    page.getByTestId("icing-conditions").locator("tbody tr"),
  ).toHaveCount(6);
  await page.reload();
  await expect(page.getByTestId("calculator-marker")).toBeVisible();
  await expect(
    page.getByLabel("Inspect pressure altitude", { exact: true }),
  ).toHaveValue("35000");
});

test("accepts non-ISA input combinations, rejects conflicts and transfers the actual temperature", async ({
  page,
}) => {
  await navigate(page, "Calculator");
  await page.getByRole("button", { name: "Clear inputs", exact: true }).click();
  await page.getByLabel("Assume ISA", { exact: true }).uncheck();
  await page.getByTestId("airdata-ktas").fill("350");
  await page.getByTestId("airdata-sat").fill("-10");
  await expect(page.getByTestId("airdata-status")).toContainText("Enter three");
  await page.getByTestId("airdata-pressureAltitude").fill("20000");
  await expect(page.getByTestId("airdata-status")).toContainText("All values");
  const mach = Number(await page.getByTestId("airdata-mach").inputValue());
  expect(mach).toBeGreaterThan(0.5);
  expect(mach).toBeLessThan(0.7);
  await page.getByTestId("airdata-tat").fill("100");
  await expect(page.getByTestId("airdata-status")).toContainText(
    "do not describe",
  );
  await expect(
    page.getByRole("button", { name: "Show in Envelope", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Clear TAT input", exact: true })
    .click();
  await expect(page.getByTestId("airdata-status")).toContainText("All values");
  await page
    .getByRole("button", { name: "Show in Icing", exact: true })
    .click();
  await expect(page.getByTestId("airdata-sat")).toHaveValue("-10");
  expect(
    Number(
      await page
        .getByLabel("ISA temperature offset", { exact: true })
        .inputValue(),
    ),
  ).toBeCloseTo(14.624, 2);
});

test("clicks an icing point, changes droplet size, and supports a custom freestream probe case", async ({
  page,
}) => {
  await navigate(page, "Icing");
  const svg = page.getByTestId("icing-chart").locator("svg");
  const box = (await svg.boundingBox())!;
  await svg.click({ position: { x: box.width * 0.65, y: box.height * 0.55 } });
  await expect(page.getByTestId("icing-conditions")).toBeVisible();
  await page.getByLabel("Inspect Mach", { exact: true }).fill(".5");
  await page
    .getByLabel("Inspect pressure altitude", { exact: true })
    .fill("15000");
  const continuous = page.locator('[data-icing-condition="c-continuous"]');
  await expect(continuous.locator("td").nth(1)).toHaveText("Inside");
  const before = Number(await continuous.locator("td").nth(2).innerText());
  await page
    .getByLabel("Appendix C mean effective diameter", { exact: true })
    .fill("30");
  expect(
    Number(await continuous.locator("td").nth(2).innerText()),
  ).toBeLessThan(before);
  await page
    .getByLabel("Use custom probe water contents", { exact: true })
    .check();
  await page.getByLabel("Probe freestream LWC", { exact: true }).fill("1");
  await page.getByLabel("Probe freestream IWC", { exact: true }).fill("4");
  await page
    .getByLabel("Installation concentration factor", { exact: true })
    .fill("2");
  await expect(
    page
      .getByTestId("probe-condition")
      .getByText("Local TWC", { exact: true })
      .locator("..")
      .locator(".metric-value"),
  ).toContainText("10");
  await svg.focus();
  await page.keyboard.press("ArrowUp");
  await expect(
    page.getByLabel("Inspect pressure altitude", { exact: true }),
  ).toHaveValue("15500");
});

test("every envelope catalog make and model renders without invalid SVG coordinates", async ({
  page,
}) => {
  await navigate(page, "Envelope");
  test.setTimeout(90000);
  const makes = await page
    .getByLabel("Aircraft make", { exact: true })
    .locator("option")
    .allTextContents();
  for (const make of makes) {
    await page.getByLabel("Aircraft make", { exact: true }).selectOption(make);
    const models = await page
      .getByLabel("Aircraft model", { exact: true })
      .locator("option")
      .allTextContents();
    for (const model of models) {
      await page
        .getByLabel("Aircraft model", { exact: true })
        .selectOption(model);
      await expect(page.getByTestId("operating-envelope")).toBeVisible();
      await expect(
        page.locator('svg [d*="NaN"], svg [d*="Infinity"]'),
      ).toHaveCount(0);
      await expect(page.locator("[data-profile-kind]")).toHaveCount(6);
    }
  }
});

test("new tabs fit both themes and remain usable with storage unavailable", async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    for (const method of ["getItem", "setItem"])
      Object.defineProperty(Storage.prototype, method, {
        value() {
          throw new DOMException("Storage unavailable", "SecurityError");
        },
      });
  });
  await page.reload();
  for (const name of ["Envelope", "Icing", "Calculator"]) {
    await navigate(page, name);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      ),
    ).toBe(false);
    await page.locator(".theme-toggle").click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      ),
    ).toBe(false);
  }
  await expect(page.getByTestId("airdata-status")).toContainText("All values");
  await page.screenshot({
    path: `/tmp/aerfec-new-calculator-${info.project.name}.png`,
    fullPage: true,
  });
});

test("keeps both Appendix D intervals shaded and inspectable", async ({
  page,
}) => {
  await navigate(page, "Icing");
  await expect(page.locator('[data-icing-window="d-crystal"] > g')).toHaveCount(
    2,
  );
  await page.getByLabel("Inspect Mach", { exact: true }).fill("0.62");
  for (const h of [15000, 39500, 35000]) {
    await page
      .getByLabel("Inspect pressure altitude", { exact: true })
      .fill(String(h));
    const row = page.locator('[data-icing-condition="d-crystal"] td');
    await expect(row.nth(1)).toHaveText(h === 35000 ? "Outside" : "Inside");
    if (h !== 35000)
      expect(Number(await row.nth(4).innerText())).toBeGreaterThan(0);
  }
  // A warmer profile crosses the cold edge at neither end of the ISA gap.
  await page.getByLabel("ISA temperature offset", { exact: true }).fill("5");
  await expect(page.locator('[data-icing-window="d-crystal"] > g')).toHaveCount(
    1,
  );
  await expect(
    page.locator('[data-icing-condition="d-crystal"] td').nth(1),
  ).toHaveText("Inside");
});

test("converts air flux and mixed-unit inputs, chart points and icing distances without changing the solution", async ({
  page,
}) => {
  await navigate(page, "Calculator");
  const field = (name: string) => page.getByTestId("airdata-" + name);
  const units = async (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  expect(Number(await field("massFlux").inputValue())).toBeCloseTo(17.983, 3);
  await units("Imperial");
  expect(Number(await field("massFlux").inputValue())).toBeCloseTo(17.983, 3);
  expect(Number(await field("sat").inputValue())).toBeCloseTo(-65.81, 1);
  await units("Metric");
  await expect(field("pressureAltitude")).toHaveValue("10668");
  expect(Number(await field("massFlux").inputValue())).toBeCloseTo(87.8, 3);
  await field("pressureAltitude").fill("6096");
  await units("Imperial");
  await page.getByLabel("Assume ISA").uncheck();
  await field("sat").fill("14");
  await page.reload();
  await units("Aviation");
  await expect(field("pressureAltitude")).toHaveValue("20000");
  await expect(field("sat")).toHaveValue("-10");
  await units("Metric");
  await page.getByRole("button", { name: "Show in Icing" }).click();
  await expect(
    page.getByLabel("Inspect pressure altitude", { exact: true }),
  ).toHaveValue("6096");
  await expect(page.getByTestId("icing-chart")).toContainText(
    "Pressure altitude (m)",
  );
  await expect(
    page.getByLabel("Continuous / SLD / crystal cloud length"),
  ).toHaveValue("32.2248");
  await units("Imperial");
  await expect(
    page.getByLabel("Inspect pressure altitude", { exact: true }),
  ).toHaveValue("20000");
  expect(
    Number(await page.getByLabel("ISA temperature offset").inputValue()),
  ).toBeCloseTo(26.3232, 3);
  await navigate(page, "Envelope");
  await expect(page.getByTestId("calculator-marker")).toBeVisible();
});

test("finds a variant across makes, shares it with Icing and preserves the GA-only selector", async ({
  page,
}) => {
  await navigate(page, "Envelope");
  const search = page.getByLabel("Find aircraft");
  await search.fill("TBM960");
  await page.locator(".aircraft-matches button").first().click();
  await expect(
    page.getByLabel("Aircraft variant").locator("option:checked"),
  ).toHaveText("960");
  await search.fill("787-9 Trent");
  await search.press("Enter");
  await expect(page.locator(".envelope-summary")).toContainText("350 KEAS");
  await navigate(page, "Icing");
  await expect(page.getByLabel("Aircraft model", { exact: true })).toHaveValue(
    "787-9",
  );
  await search.fill("RV-7A");
  await search.press("Enter");
  await expect(page.getByLabel("Aircraft make", { exact: true })).toHaveValue(
    "Van's",
  );
  await navigate(page, "Performance");
  await expect(
    page.getByLabel("Reference aircraft", { exact: true }).locator("option"),
  ).toHaveCount(212);
});

test("transfers scenario cruise and the full trip and shows actual loading endpoints", async ({
  page,
}) => {
  if (!(await page.getByLabel("Reference aircraft").isVisible()))
    await page.locator(".scenario-shell > summary").click();
  await expect(page.getByLabel("Objective", { exact: true })).toHaveValue(
    "fast",
  );
  const initial = Number(
    (await page.getByTestId("true-mach").innerText())
      .replace("Mach", "")
      .trim(),
  );
  for (const tab of ["Envelope", "Icing"]) {
    await page
      .getByRole("button", { name: "View in " + tab, exact: true })
      .click();
    await expect(page.getByTestId("scenario-marker")).toBeVisible();
    await expect(
      page.getByLabel("Aircraft model", { exact: true }),
    ).toHaveValue("RV-7");
    expect(
      Number(
        await page.getByLabel("Inspect Mach", { exact: true }).inputValue(),
      ),
    ).toBeCloseTo(initial, 3);
    await navigate(page, "Performance");
  }
  await navigate(page, "Climb & Trip");
  await page.getByLabel("Dest Elev − Dep Elev").fill("2500");
  await expect(page.locator("tbody tr").last()).toContainText("2,500");
  await page
    .getByRole("button", { name: "View in Envelope", exact: true })
    .click();
  const trace = page.getByTestId("trip-trace");
  await expect(trace.locator("path")).toHaveCount(3);
  expect(
    Number(await trace.locator("circle").first().getAttribute("cy")),
  ).toBeGreaterThan(
    Number(await trace.locator("circle").last().getAttribute("cy")),
  );
  await navigate(page, "Weight & Balance");
  const takeoff = page.locator('circle[aria-label="Takeoff"]'),
    landing = page.locator('circle[aria-label="Landing"]');
  await expect(takeoff).toBeVisible();
  await expect(landing).toBeVisible();
  expect(Number(await landing.getAttribute("cy"))).toBeGreaterThan(
    Number(await takeoff.getAttribute("cy")),
  );
  await navigate(page, "Climb & Trip");
  await page.getByLabel("Dest Elev − Dep Elev").fill("9500");
  await expect(
    page.getByRole("button", { name: "View in Envelope", exact: true }),
  ).toBeDisabled();
  await navigate(page, "Weight & Balance");
  await expect(landing).toHaveCount(0);
});

test("converts saved Aviation flux per square inch exactly once", async ({
  page,
}) => {
  await navigate(page, "Calculator");
  await page.evaluate(() => {
    const key = "aerfec.flight-tools.v1";
    const saved = JSON.parse(localStorage.getItem(key)!);
    saved.version = 1;
    saved.calculator.values = { mach: "0.78", massFlux: "0.124881" };
    saved.calculator.inputUnits = { massFlux: "aviation" };
    localStorage.setItem(key, JSON.stringify(saved));
  });
  for (let i = 0; i < 2; i++) {
    await page.reload();
    expect(
      Number(await page.getByTestId("airdata-massFlux").inputValue()),
    ).toBeCloseTo(17.982864, 5);
    expect(
      Number(await page.getByTestId("airdata-pressureAltitude").inputValue()),
    ).toBeCloseTo(35000, -1);
  }
});

test("keeps icing values when the aircraft cannot fly the selected condition", async ({
  page,
}) => {
  await expect(
    page.getByRole("heading", { name: "Cruise Performance", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "TAS vs Power Setting", exact: true }),
  ).toBeVisible();
  await navigate(page, "Icing");
  await expect(
    page.getByRole("heading", {
      name: "Inspect Flight Condition",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "Conditions at Selected Point",
      exact: true,
    }),
  ).toBeVisible();
  const layer = page.getByRole("checkbox", { name: /Appendix D.*Appendix P/ });
  await expect(layer).toBeChecked();
  await page.getByLabel("Inspect Mach", { exact: true }).fill("0.72");
  const altitude = page.getByLabel("Inspect pressure altitude", {
    exact: true,
  });
  await altitude.fill("39500");
  const status = page.locator(".inspection-panel .badge");
  await expect(status).toHaveText("Within reference envelope");
  const row = page.locator('[data-icing-condition="d-crystal"]');
  await expect(row).toContainText("CS-25 Appendix P");
  await expect(row.locator("td").nth(1)).toHaveText("Inside");
  const table = page.getByTestId("icing-conditions");
  const initial = await table.innerText();
  await page
    .getByLabel("Aircraft make", { exact: true })
    .selectOption("Mooney");
  await expect(status).toHaveText("Outside reference envelope");
  await expect(altitude).toHaveValue("39500");
  expect(await table.innerText()).toEqual(initial);
  expect(Number(await row.locator("td").nth(4).innerText())).toBeGreaterThan(0);
  await altitude.fill("15000");
  await expect(status).toHaveText("Outside reference envelope");
  await layer.uncheck();
  await expect(page.locator('[data-icing-window="d-crystal"]')).toHaveCount(0);
  for (const id of [
    "c-continuous",
    "c-intermittent",
    "o-drizzle",
    "d-crystal",
  ]) {
    const values = page.locator('[data-icing-condition="' + id + '"] td');
    await expect(values.nth(1)).toHaveText("Inside");
    expect(Number(await values.nth(4).innerText())).toBeGreaterThan(0);
    expect(Number(await values.nth(5).innerText())).toBeGreaterThan(0);
  }
  await altitude.fill("35000");
  await expect(table.locator("caption")).toContainText("No icing window");
  await expect(row.locator("td").nth(4)).toHaveText("—");
});

test("clips crystal shading to a GA ceiling and persists optional layers", async ({
  page,
}) => {
  await navigate(page, "Icing");
  await page
    .getByLabel("Aircraft make", { exact: true })
    .selectOption("Mooney");
  const chart = page.getByTestId("icing-chart");
  await expect(
    chart.locator('[data-icing-window="d-crystal"] > g'),
  ).toHaveCount(1);
  await expect(chart.getByTestId("crystal-label")).toHaveCount(0);
  const tests = page.getByRole("group", {
    name: "Engine, probe and precipitation layers",
  });
  await expect(tests.getByRole("checkbox")).toHaveCount(5);
  for (const layer of await tests.getByRole("checkbox").all())
    await layer.check();
  await page.reload();
  for (const layer of await tests.getByRole("checkbox").all())
    await expect(layer).toBeChecked();
  for (const name of ["engine-glaze", "engine-rime", "b-rain", "b-hail"])
    await expect(
      chart.locator('[data-icing-window="' + name + '"]'),
    ).toBeVisible();
  await page.getByLabel("Inspect Mach", { exact: true }).fill("0.45");
  const alt = page.getByLabel("Inspect pressure altitude", { exact: true });
  await alt.fill("15000");
  const table = page.getByTestId("test-conditions");
  await expect(
    table.locator('[data-test-layer="engine-ice"]').first(),
  ).toContainText("Min LWC 2");
  await expect(table.locator('[data-test-layer="b-hail"]')).toContainText(
    "HWC 10",
  );
  await alt.fill("35000");
  await expect(
    table.locator('[data-test-layer="amc-probe"]').last(),
  ).toContainText("Inside");
  await expect(
    page.locator('[data-icing-condition="d-crystal"]'),
  ).toContainText("Outside");
  await alt.fill("8500");
  await expect(table.locator('[data-test-layer="heavy-rain"]')).toHaveCount(3);
  await expect(
    table.locator('[data-test-layer="heavy-rain"]').last(),
  ).toContainText("LWC 15");
  await page.getByRole("button", { name: "Metric", exact: true }).click();
  await expect(
    table.locator('[data-test-layer="heavy-rain"]').first(),
  ).toContainText("92.6 km");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  ).toBe(true);
  await navigate(page, "Envelope");
  await expect(page.locator("[data-icing-window]")).toHaveCount(0);
});

test("applies the requested layer defaults once to older sessions", async ({
  page,
}) => {
  await navigate(page, "Icing");
  const selected = () =>
    page
      .locator(".icing-layer-controls input")
      .evaluateAll((nodes) =>
        nodes.map((n) => (n as HTMLInputElement).checked),
      );
  const defaults = [
    true,
    true,
    true,
    true,
    true,
    true,
    true,
    false,
    false,
    false,
    false,
    false,
  ];
  expect(await selected()).toEqual(defaults);
  await expect(page.getByText("Test Layers", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/\d+ aircraft variants/)).toHaveCount(0);
  await page.evaluate(() => {
    const key = "aerfec.flight-tools.v1",
      session = JSON.parse(localStorage.getItem(key)!);
    session.version = 2;
    session.visibleIcing = ["c-continuous", "amc-probe"];
    session.icing.includeExtension = false;
    session.settings.isaOffsetC = 3;
    localStorage.setItem(key, JSON.stringify(session));
  });
  await page.reload();
  await expect(page.getByLabel("ISA temperature offset")).toHaveValue("3");
  expect(await selected()).toEqual(defaults);
  const crystal = page.getByRole("checkbox", {
    name: /Appendix D.*Appendix P/,
  });
  await crystal.uncheck();
  await page.reload();
  await expect(crystal).not.toBeChecked();
  await navigate(page, "Envelope");
  await expect(page.getByText(/\d+ aircraft variants/)).toHaveCount(0);
});

test("paints both Appendix D regions and confines all fills to the E175 outline", async ({
  page,
}) => {
  await navigate(page, "Icing");
  const chart = page.getByTestId("icing-chart").locator("svg");
  const crystal = page.getByRole("checkbox", {
    name: /Appendix D.*Appendix P/,
  });
  // Check rendered pixels, not just the existence of an SVG element. Sample the
  // two ISA bands, the gap and three positions outside the aircraft envelope.
  const samples = async () => {
    const png = await chart.screenshot({ scale: "css" });
    return chart.evaluate(async (svg, encoded) => {
      const image = new Image();
      image.src = "data:image/png;base64," + encoded;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      const grid = svg.querySelectorAll<SVGLineElement>(".gridline.vertical");
      const left = grid[0].x1.baseVal.value,
        right = grid[grid.length - 1].x1.baseVal.value;
      const top = grid[0].y1.baseVal.value,
        bottom = grid[0].y2.baseVal.value;
      return [
        [0.5, 15000],
        [0.74, 39500],
        [0.57, 35000],
        [0.04, 14500],
        [0.7, 43000],
        [0.88, 20000],
        [0.4, 8300], // rain only
        [0.4, 9550], // intersection of rain and probe
      ].map(([mach, h]) => {
        const x = left + ((right - left) * mach) / 0.9,
          y = bottom - ((bottom - top) * h) / 45000;
        const data = ctx.getImageData(
          Math.round(x) - 2,
          Math.round(y) - 2,
          5,
          5,
        ).data;
        return Array.from(data);
      });
    }, png.toString("base64"));
  };
  const bands = chart.locator('[data-icing-window="d-crystal"] > g');
  await expect(bands).toHaveCount(2);
  await expect(bands.first().locator("rect").first()).toHaveAttribute(
    "opacity",
    "0.08",
  );
  await expect(chart.getByTestId("crystal-label")).toHaveCount(0);
  const enabled = await samples();
  await crystal.uncheck();
  const disabled = await samples();
  const difference = (a: number[], b: number[]) =>
    a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
  for (const i of [0, 1])
    expect(difference(enabled[i], disabled[i])).toBeGreaterThan(3);
  expect(enabled.slice(2, 7)).toEqual(disabled.slice(2, 7));
  const layers = await page.locator(".icing-layer-controls input").all();
  for (const input of layers) await input.check();
  const all = await samples();
  for (const input of layers) await input.uncheck();
  const none = await samples();
  expect(all.slice(3, 6)).toEqual(none.slice(3, 6));
  expect(all[0]).toEqual(none[0]);
  expect(all[6]).toEqual(none[6]);
  expect(difference(all[7], none[7])).toBeGreaterThan(3);
  // A filter alone paints nothing. Apply each to a cloud that spans both edges.
  const probe = page.getByRole("checkbox", { name: /AMC 25.1324/ });
  const rain = page.getByRole("checkbox", { name: /25.1323/ });
  await probe.check();
  expect(await samples()).toEqual(none);
  await layers[0].check();
  const probeOnly = await samples();
  expect(probeOnly[6]).toEqual(none[6]);
  expect(difference(probeOnly[0], none[0])).toBeGreaterThan(2);
  await probe.uncheck();
  await rain.check();
  const rainOnly = await samples();
  expect(rainOnly[0]).toEqual(none[0]);
  expect(difference(rainOnly[6], none[6])).toBeGreaterThan(2);
});

test("shares the speed axis and preserves a supersonic inspection across conversions", async ({
  page,
}) => {
  await navigate(page, "Icing");
  const search = page.getByLabel("Find aircraft");
  await search.fill("Concorde");
  await search.press("Enter");
  const axis = (name: string) =>
    page
      .getByRole("group", { name: "Horizontal axis" })
      .getByRole("button", { name });
  const speed = (name: string) => page.getByLabel("Inspect " + name);
  const chart = page.getByTestId("icing-chart");
  await expect(axis("Mach")).toHaveAttribute("aria-pressed", "true");
  await speed("Mach").fill("2");
  const altitude = page.getByLabel("Inspect pressure altitude");
  await altitude.fill("55000");
  await axis("KCAS").click();
  await expect(chart.locator("text.envelope-axis-title").last()).toHaveText(
    "KCAS",
  );
  expect(Number(await speed("KCAS").inputValue())).toBeCloseTo(478.965, 2);
  await altitude.clear();
  await altitude.fill("55000");
  await axis("KTAS").click();
  expect(Number(await speed("KTAS").inputValue())).toBeCloseTo(1147.138, 2);
  await chart.locator("svg").press("ArrowRight");
  await chart.locator("svg").press("ArrowUp");
  await expect(altitude).toHaveValue("55500");
  expect(Number(await speed("KTAS").inputValue())).toBeCloseTo(1148.138, 2);
  await navigate(page, "Envelope");
  await expect(
    page
      .getByTestId("envelope-chart")
      .locator("text.envelope-axis-title")
      .last(),
  ).toHaveText("KTAS");
  await page.reload();
  await expect(axis("KTAS")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Aircraft model", { exact: true })).toHaveValue(
    "Concorde",
  );
  await page.getByRole("button", { name: /^4\. Mach 2 Cruise/i }).click();
  await axis("Mach").click();
  await expect(speed("Mach")).toHaveValue("2");
  await expect(altitude).toHaveValue("55000");
});

test("edits a calculator handoff in either inspector and recalculates the plotted point", async ({
  page,
}) => {
  await navigate(page, "Calculator");
  await page.getByRole("button", { name: "Show in Icing" }).click();
  const field = (key: string) => page.getByTestId("airdata-" + key);
  await expect(
    page.locator(".inspection-panel .airdata-grid input"),
  ).toHaveCount(8);
  await field("pressureAltitude").fill("15000");
  await field("ktas").fill("280");
  await field("sat").fill("-10");
  await expect(page.getByLabel("Assume ISA")).not.toBeChecked();
  await expect(field("mach")).toHaveAttribute("data-value-kind", "calculated");
  expect(Number(await field("mach").inputValue())).toBeCloseTo(0.44295, 4);
  await expect(page.getByTestId("calculator-marker")).toBeVisible();
  await expect(page.getByTestId("icing-conditions")).toBeVisible();
  const tat = Number(await field("tat").inputValue());
  await navigate(page, "Envelope");
  await page.getByLabel("TAT recovery factor").fill("0.9");
  expect(Number(await field("tat").inputValue())).toBeLessThan(tat);
  await field("massFlux").fill("25");
  await expect(field("ktas")).toHaveAttribute("data-value-kind", "calculated");
  await navigate(page, "Calculator");
  await expect(field("massFlux")).toHaveValue("25");
  await navigate(page, "Envelope");
  await page.getByRole("button", { name: "Clear inputs" }).click();
  await expect(page.getByTestId("calculator-marker")).toHaveCount(0);
  await field("mach").fill("0.55");
  await expect(page.getByTestId("airdata-status")).toContainText("Enter three");
  await field("sat").fill("-12");
  await field("densityAltitude").fill("18000");
  await expect(page.getByTestId("calculator-marker")).toBeVisible();
});

test("local probe cases use a temporary atmosphere and stay out of the saved session", async ({
  page,
}) => {
  await navigate(page, "Icing");
  const panel = page.getByTestId("probe-reference");
  const field = (label: string) => panel.getByLabel(label, { exact: true });
  const saved = () =>
    page.evaluate(() => localStorage.getItem("aerfec.flight-tools.v1"));
  const before = await saved();
  expect(before).toBeTruthy();
  await field("Application cruise altitude").fill("27000");
  await expect(panel.getByText(/Choose 2a or 2b/)).toBeVisible();
  await field("Probe class").selectOption("3");
  const data = {
    format: "aerfec-probe-v1",
    review: { mach: 0.5, speedRatio: 0.8, machDrop: 0.15 },
    cases: [
      {
        name: "Synthetic",
        kind: "mixed",
        group: "3",
        pitot: [0, 9, -9],
        combined: [0, 8, -8],
        altitudeFt: 19000,
        ktas: 230,
        sat: -15,
        mach: 0.37,
        mmd: [120, 180],
        mvd: [25, 25],
        stages: [{ lwc: 0.7, iwc: 2.2, seconds: 90 }],
      },
    ],
  };
  await field("Local reference cases").setInputFiles({
    name: "synthetic.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await expect(panel.getByText("0°, 9°, -9°")).toBeVisible();
  await field("Probe type").selectOption("combined");
  await expect(panel.getByText("0°, 8°, -8°")).toBeVisible();
  const local = panel.getByTestId("probe-stages").locator("tbody td").nth(4);
  await expect(local).toHaveText("—");
  await field("Case concentration factor").fill("1.5");
  await expect(local).toHaveText("1.05 / 3.3");
  await field("Tunnel constraint").selectOption("speed");
  await field("Tunnel TAS").fill("150");
  await expect(panel.getByRole("alert")).toContainText("Re-evaluate");
  await panel.getByRole("button", { name: "Plot tunnel point" }).click();
  await expect(page.getByTestId("airdata-ktas")).toHaveValue(/^150(\.0*)?$/);
  expect(await saved()).toBe(before);
  await panel.getByRole("button", { name: "Unload cases" }).click();
  await expect(field("Local reference cases")).toBeVisible();
  await expect(
    page.getByLabel("ISA temperature offset", { exact: true }),
  ).toHaveValue(/^0(\.0*)?$/);
  await expect(panel.getByTestId("probe-stages")).toHaveCount(0);
});
