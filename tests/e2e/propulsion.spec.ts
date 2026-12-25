import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

const field = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function scenario(page: Page) {
  if (!(await field(page, "Reference aircraft").isVisible()))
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
  await field(page, "Cruise altitude").fill("7500");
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

test("compares propulsion curves and applies a ranked propeller to the scenario", async ({
  page,
}) => {
  await page.getByRole("button", { name: /Pin comparison/ }).click();
  await field(page, "Compare propulsion with").selectOption("0");
  await expect(page.locator(".propulsion-charts")).toContainText(
    "Pinned limit",
  );
  await scenario(page);
  await field(page, "Engine").selectOption("io360-a1a-rajay");
  await expect(page.locator(".propulsion-charts")).toContainText(
    "Pinned limit",
  );
  await page.locator(".propeller-table > summary").click();
  await field(page, "Rank propellers by").selectOption("efficiency");
  const use = page.locator(".propeller-table button:enabled").first();
  const name = (await use.getAttribute("aria-label"))!.slice(4);
  await use.click();
  await expect(
    page.locator(".propeller-table button:disabled"),
  ).toHaveAttribute("aria-label", "Selected " + name);
  await button(page, "Performance").click();
  await scenario(page);
  await expect(field(page, "Propeller").locator("option:checked")).toHaveText(
    name,
  );
  await expect(page.getByTestId("true-airspeed")).not.toContainText("—");
});

test("shares installation results with Weight & Balance without adding the mass twice", async ({
  page,
}) => {
  await field(page, "Solve installation for").selectOption("cg");
  await field(page, "Removed assembly weight").fill("350");
  await field(page, "Removed assembly CG arm").fill("25");
  await field(page, "New assembly weight").fill("330");
  await field(page, "New assembly CG arm").fill("23");
  await button(page, "Apply new empty weight & CG").click();
  await button(page, "Weight & Balance").click();
  await scenario(page);
  await expect(field(page, "Aircraft empty weight")).toHaveValue("1094");
  await expect(button(page, "Applied to scenario")).toBeDisabled();
  await field(page, "New assembly weight").fill("340");
  await button(page, "Apply new empty weight & CG").click();
  await expect(field(page, "Aircraft empty weight")).toHaveValue("1104");
  await button(page, "Propulsion").click();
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
