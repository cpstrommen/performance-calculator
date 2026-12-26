// Use the application loaders so the report exercises the shipped model.
import { createServer } from "vite";
import { readFileSync, writeFileSync } from "node:fs";

const file = new URL("../docs/DESCENT_AUDIT.md", import.meta.url);
const server = await createServer({
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: "custom",
});
try {
  const { aircraft, engines, defaultScenario } =
    await server.ssrLoadModule("/src/data.ts");
  const { mission, tripDefaults } = await server.ssrLoadModule(
    "/src/core/mission.ts",
  );
  const { descentReference } = await server.ssrLoadModule(
    "/src/core/descent.ts",
  );
  const { tasToCas, atmosphereAt } = await server.ssrLoadModule(
    "/src/core/atmosphere.ts",
  );
  const { U } = await server.ssrLoadModule("/src/core/units.ts");
  const rows = [
    "# Descent Audit by Aircraft",
    "",
    "This report runs the [trip model](DESCENT.md) with the stock installation, default loading, sea-level departure and destination, standard atmosphere, no wind and an 8,000 ft cruise. It uses 300 NM unless the default fuel load runs out. In that case it retries 80 NM at the same altitude. The SubSonex requires a jet thrust model and has no trip solution.",
    "",
    "The reference column gives a published power-on target in KIAS where one is used. All other targets come from the performance model. Top KCAS and KTAS reflect speed and power constraints. End KTAS is the modeled terminal speed at destination elevation. Distance and fuel cover only descent. The drag column flags a segment where the clean model would need additional drag at the assumed minimum power. The report checks numerical behavior. Individual aircraft still need independent flight or handbook comparisons.",
    "",
    "Recreate with `node scripts/descent_report.mjs` from the repository root. Use `--check` to compare without overwriting.",
    "",
    "| Aircraft | Trip NM | Sink ft/min | Reference KIAS | Top KCAS | Top KTAS | End KTAS | Descent NM | US gal | Extra drag |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |",
  ];
  let evaluated = 0,
    extraDrag = 0;
  for (const a of [...aircraft].sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  )) {
    const e = engines.find((x) => x.id === a.engineId);
    if (e.kind === "jet") continue;
    let s = defaultScenario(a);
    let trip = mission(a, e, e, s);
    if (trip.error?.includes("fuel")) {
      s = tripDefaults(a, e, e, { ...s, missionDistanceM: 80 * U.nm });
      trip = mission(a, e, e, s);
    }
    if (trip.error || trip.summary.excessPower)
      throw new Error(a.id + " " + (trip.error ?? "requires excess power"));
    const start = trip.points.find((p) => p.phase === "Descent"),
      end = trip.points.at(-1);
    const cas = tasToCas(
      start.tasMs,
      atmosphereAt(s.atmosphere, start.altitudeM),
    );
    const row = [
      a.name,
      Math.round(s.missionDistanceM / U.nm),
      Math.round((60 * s.descentRateMs) / U.ft),
      descentReference(a.id) ?? "—",
      (cas / U.knot).toFixed(1),
      (start.tasMs / U.knot).toFixed(1),
      (end.tasMs / U.knot).toFixed(1),
      ((end.distanceM - start.distanceM) / U.nm).toFixed(1),
      ((end.fuelBurnM3 - start.fuelBurnM3) / U.gal).toFixed(2),
      trip.summary.extraDrag ? "Yes" : "No",
    ];
    evaluated++;
    if (trip.summary.extraDrag) extraDrag++;
    rows.push("| " + row.join(" | ") + " |");
  }
  rows.splice(
    2,
    0,
    `**${evaluated} stock profiles completed.** Of these, ${extraDrag} require additional drag during at least one descent step.`,
    "",
  );
  const content = rows.join("\n") + "\n";
  if (process.argv.includes("--check")) {
    if (readFileSync(file, "utf8") !== content)
      throw new Error(
        "Run node scripts/descent_report.mjs to refresh the descent audit.",
      );
  } else writeFileSync(file, content);
  console.log("Descent audit passed.");
} finally {
  await server.close();
}
