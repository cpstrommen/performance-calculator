import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

const field = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function scenario(page: Page) {
  if (!(await field(page, "Airframe").isVisible()))
    await page.locator(".scenario-shell > summary").click();
}
test.beforeEach(async ({ page }) => {
  await page.goto("./#propulsion");
  await expect(
    page.getByRole("heading", { name: "Propulsion", exact: true }),
  ).toBeVisible();
});

test("propulsion inspection is independent of the shared cruise state", async ({
  page,
}) => {
  const summary = page.getByTestId("propulsion-cruise");
  const original = await summary.innerText();
  await button(page, "Static").click();
  await expect(field(page, "Inspect TAS")).toHaveValue("0");
  await expect(page.locator(".propulsion-values")).toContainText(
    "Efficiency0.0 %",
  );
  await field(page, "Propeller chart").selectOption("mach");
  await field(page, "Inspect TAS").fill("120");
  await expect(summary).toHaveText(original, { useInnerText: true });
  await button(page, "Metric").click();
  expect(Number(await field(page, "Inspect TAS").inputValue())).toBeCloseTo(
    222.24,
    2,
  );
  await button(page, "Aviation").click();
  await page.locator(".propulsion-charts svg").last().click();
  await expect(field(page, "Inspect TAS")).not.toHaveValue("120");
  await button(page, "Cruise").click();
  expect(Number(await field(page, "Inspect TAS").inputValue())).toBeGreaterThan(
    140,
  );
  await field(page, "Engine chart").selectOption("flow");
  await page.locator(".propulsion-charts svg").first().click();
  await scenario(page);
  await expect(field(page, "Cruise altitude")).not.toHaveValue("8000");
  await field(page, "Cruise altitude").fill("8000");
  const slider = field(page, "Cruise altitude slider");
  await expect(slider).toHaveValue("8000");
  await button(page, "Metric").click();
  await slider.fill("2100");
  await expect(field(page, "Cruise altitude")).toHaveValue("2100");
  await button(page, "Aviation").click();
  await slider.fill("7500");
  await expect(field(page, "Cruise altitude")).toHaveValue("7500");
  await expect(summary).toContainText("7,500 ft MSL");
  await page.locator("#power-slider").fill("65");
  await button(page, "Best thrust").click();
  await button(page, "Performance").click();
  await expect(field(page, "Objective")).toHaveValue("optimized");
  await expect(page.locator(".hero-sub")).toContainText("65.0% requested");
  await button(page, "Climb & Trip").click();
  await expect(field(page, "Cruise altitude")).toHaveValue("7500");
  await expect(button(page, "View in Envelope")).toBeEnabled();
  await expect(page.locator(".autosave")).toHaveText("Saved on this device");
  await page.reload();
  await scenario(page);
  await expect(field(page, "Requested power")).toHaveValue("65");
});

test("uses the best ranked propeller across the planning tabs", async ({
  page,
}) => {
  await scenario(page);
  await field(page, "Engine").selectOption("io360-a1a-rajay");
  await expect(field(page, "Propeller")).toHaveValue("hartzell-f7497");
  await expect(page.locator(".swap-card")).toHaveCount(0);
  await page.locator(".propeller-table > summary").click();
  await field(page, "Rank propellers by").selectOption("efficiency");
  const name = await page.locator(".best-prop").innerText();
  const first = page.locator(".propeller-table tbody tr").first();
  await expect(first).toContainText(name);
  // A catalog default can already lead this ranking. Exercise the row
  // controls before asking the optimizer to return to the first row.
  await page
    .locator(".propeller-table tbody tr")
    .nth(1)
    .getByRole("button")
    .click();
  await button(page, "Use best").click();
  await expect(button(page, "Best selected")).toBeDisabled();
  await expect(first.getByRole("button")).toBeDisabled();
  for (const tab of [
    "Performance",
    "Aerodynamics",
    "Climb & Trip",
    "Weight & Balance",
  ]) {
    await button(page, tab).click();
    await expect(field(page, "Propeller").locator("option:checked")).toHaveText(
      name,
    );
    if (tab === "Performance")
      await expect(page.getByTestId("true-airspeed")).not.toContainText("—");
  }
});

test("prefills the original assembly and recalculates the replacement when the installation changes", async ({
  page,
}) => {
  await button(page, "Weight & Balance").click();
  await scenario(page);
  const removed = field(page, "Removed assembly weight");
  const arm = field(page, "Removed assembly CG arm");
  const added = field(page, "New assembly weight");
  const original = await removed.inputValue();
  const originalArm = await arm.inputValue();
  expect(Number(original)).toBeGreaterThan(350);
  expect(Number(originalArm)).toBeGreaterThan(0);
  await expect(added).toHaveValue(original);
  await field(page, "Propeller").selectOption("whirlwind300-72");
  const lighter = await added.inputValue();
  expect(Number(lighter)).toBeLessThan(Number(original));
  await added.fill("390");
  await button(page, "Auto New assembly weight").click();
  await expect(added).toHaveValue(lighter);
  await added.fill("395");
  await button(page, "Propulsion").click();
  await field(page, "Engine").selectOption("pt6a27");
  await button(page, "Weight & Balance").click();
  await expect(added).not.toHaveValue("395");
  await expect(removed).toHaveValue(original);
  await expect(arm).toHaveValue(originalArm);
  await button(page, "Metric").click();
  expect(Number(await removed.inputValue())).toBeCloseTo(
    Number(original) * 0.45359237,
    2,
  );
  await field(page, "Airframe").selectOption("c172s");
  await expect(removed).toHaveValue(await added.inputValue());
  await expect(arm).not.toHaveValue(originalArm);
});

test("shares installation results with Weight & Balance without adding the mass twice", async ({
  page,
}) => {
  await button(page, "Weight & Balance").click();
  await expect(field(page, "Solve installation for")).toHaveValue("cg");
  await field(page, "Removed assembly weight").fill("350");
  await field(page, "Removed assembly CG arm").fill("25");
  await field(page, "New assembly weight").fill("330");
  await field(page, "New assembly mounting arm").fill("23");
  await button(page, "Apply new empty weight & CG").click();
  await button(page, "Weight & Balance").click();
  await scenario(page);
  await expect(field(page, "Aircraft empty weight")).toHaveValue("1094");
  await expect(button(page, "Applied to scenario")).toBeDisabled();
  await field(page, "New assembly weight").fill("340");
  await button(page, "Apply new empty weight & CG").click();
  await expect(field(page, "Aircraft empty weight")).toHaveValue("1104");
  await button(page, "Propulsion").click();
  await expect(field(page, "Aircraft empty weight")).toHaveValue("1104");
  await expect(page.locator(".autosave")).toHaveText("Saved on this device");
  await page.reload();
  await button(page, "Weight & Balance").click();
  await scenario(page);
  await expect(button(page, "Applied to scenario")).toBeDisabled();
  await expect(field(page, "New assembly weight")).toHaveValue("340");
  await button(page, "Restore original empty weight & CG").click();
  await expect(field(page, "Aircraft empty weight")).toHaveValue("1114");
});
test("renders turboprop limits and handles jet selection without unusable curves", async ({
  page,
}) => {
  await scenario(page);
  await field(page, "Engine").selectOption("pt6a27");
  await expect(page.locator(".propulsion-values")).toContainText(
    "Shaft torque limit",
  );
  await expect(page.locator(".propulsion-charts")).not.toContainText(
    "MAP limit",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await field(page, "Engine").selectOption("tj100");
  await expect(page.getByText(/requires a jet thrust model/)).toBeVisible();
  await expect(page.locator(".propulsion-charts")).toHaveCount(0);
});

test("steps governor speed by ten RPM and altitude by one hundred display units", async ({
  page,
}) => {
  await scenario(page);
  for (const [label, step] of [
    ["Governor RPM", 10],
    ["Cruise altitude", 100],
  ] as const) {
    const input = field(page, label);
    await expect(input).toHaveAttribute("step", String(step));
    const initial = Number(await input.inputValue());
    await input.press("ArrowDown");
    await expect(input).toHaveValue(String(initial - step));
    await input.press("ArrowUp");
    await expect(input).toHaveValue(String(initial));
  }
  await button(page, "Metric").click();
  const altitude = field(page, "Cruise altitude");
  await altitude.press("ArrowUp");
  await expect(altitude).toHaveValue("2538.4");
});

test("moves the aircraft CG with a datum arm and matches the original CG without applying", async ({
  page,
}) => {
  await button(page, "Weight & Balance").click();
  const oldMarker = page.getByTestId("original-cg-marker");
  const marker = page.getByTestId("new-cg-marker");
  const start = await oldMarker.getAttribute("transform");
  const arm = field(page, "New assembly mounting arm");
  const output = page.locator(".swap-output");
  await field(page, "Removed assembly weight").fill("350");
  await field(page, "Removed assembly CG arm").fill("25");
  await field(page, "New assembly weight").fill("350");
  await expect(arm).toHaveValue("25");
  await arm.fill("21");
  await expect(output).toContainText("-4.00");
  await expect(output).toContainText("-1.26");
  await expect(marker).not.toHaveAttribute("transform", start!);
  await expect(oldMarker).toHaveAttribute("transform", start!);
  await arm.fill("29");
  await expect(output).toContainText("+4.00");
  await expect(output).toContainText("+1.26");
  await button(page, "Metric").click();
  await expect(output).toContainText("+10.16");
  await button(page, "Aviation").click();
  await field(page, "New assembly weight").fill("330");
  await button(page, "Match original CG").click();
  await expect(output).toContainText("No change");
  expect(Number(await arm.inputValue())).toBeCloseTo(
    (350 * 25 - 20 * 80.73) / 330,
    3,
  );
  await field(page, "Solve installation for").selectOption("arm");
  await field(page, "Target aircraft empty CG").fill("81");
  await expect(output).toContainText("81.00");
  await field(page, "Solve installation for").selectOption("cg");
  await expect(output).toContainText("81.00");
  await scenario(page);
  await expect(field(page, "Aircraft empty weight")).toHaveValue("1114");
});

test("shares the 30,000 ft cruise selector across the planning tabs", async ({
  page,
}) => {
  await scenario(page);
  const slider = field(page, "Cruise altitude slider");
  const altitude = field(page, "Cruise altitude");
  await expect(page.locator(".input-section-heading > span")).toHaveCount(0);
  await slider.press("End");
  for (const tab of [
    "Propulsion",
    "Performance",
    "Aerodynamics",
    "Climb & Trip",
    "Weight & Balance",
  ]) {
    await button(page, tab).click();
    await expect(slider).toHaveAttribute("max", "30000");
    await expect(altitude).toHaveValue("30000");
  }
  await expect(page.locator(".position-diagram figcaption")).toHaveCount(0);
  await button(page, "Metric").click();
  await slider.press("End");
  await expect(slider).toHaveValue("9144");
  await expect(altitude).toHaveValue("9144");
  await button(page, "Imperial").click();
  await expect(slider).toHaveValue("30000");
});
