"""Render the research tables from data/catalog.json using the standard library."""

from collections import Counter
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "catalog.json"
OUTPUT = ROOT / "data" / "README.md"


def cell(value):
    return str(value).replace("|", "\\|").replace("\n", " ")


def render():
    catalog = json.loads(DATA.read_text(encoding="utf-8"))
    sources = catalog["sources"]
    records = catalog["records"]
    ids = [row["id"] for row in records]
    if len(ids) != len(set(ids)):
        raise ValueError("Duplicate research record IDs")
    for row in records:
        for source_id in row.get("sources", []):
            if source_id not in sources:
                raise ValueError(f"Unknown source {source_id}: {row['id']}")
        if row["status"] not in catalog["statuses"]:
            raise ValueError(f"Unknown status: {row['status']}")
        if row["status"] in ("Published", "Source located", "Calculated", "Conflict") and not row.get("sources"):
            raise ValueError(f"Missing source: {row['id']}")
        if row["status"] == "Calculated" and not row.get("note"):
            raise ValueError(f"Missing calculation method: {row['id']}")

    counts = Counter(row["status"] for row in records)
    lines = [
        "# Aircraft and propulsion data research",
        "",
        f"Research date: **{catalog['research_date']}**. [Catalog coverage](../docs/CATALOG_COVERAGE.md) · [Project overview](../README.md).",
        "",
        catalog["scope_note"],
        "",
        f"This snapshot contains **{len(records)} research rows**, **{len(sources)} source records**, and **{len(catalog['coverage'])} catalog coverage entries**.",
        "",
        "The JSON is a research register, not a ready-to-run aircraft model. It preserves observations and gaps; full maps, applicability checks, and normalized model data still require work.",
        "",
        "The application uses [normalized models](models.json), [flap schedules](flaps.json) and [runway tables](runway-tables.json). See [methods](METHODS.md), [advanced analyses](../docs/ADVANCED_PERFORMANCE.md) and [remaining evidence](GAPS.md) for calculation details and model limits.",
        "",
        "## Contents",
        "",
        "- [Catalog coverage](#catalog-coverage)",
        "- [Engine ratings, maps, mass, and geometry](#engine-ratings-maps-mass-and-geometry)",
        "- [Airframe geometry, capacities, and performance](#airframe-geometry-capacities-and-performance-observations)",
        "- [Loading stations and CG data](#loading-stations-and-cg-data)",
        "- [Calculated examples and methods](#calculated-examples-and-estimation-methods)",
        "- [Located variant tables awaiting extraction](#located-variant-tables-and-remaining-extraction)",
        "- [Propellers](#propeller-applicability-dimensions-and-restrictions)",
        "- [Required data gaps](#required-data-gaps-and-estimation-work)",
        "- [User inputs](#user-supplied-inputs)",
        "- [Additional references and implemented estimates](#additional-acquired-references-and-implemented-estimates)",
        "- [Source register](#source-register)",
        "",
        "## Reading the tables",
        "",
        "| Status | Meaning |",
        "| --- | --- |",
    ]
    for status, definition in catalog["statuses"].items():
        lines.append(f"| {status} ({counts[status]}) | {cell(definition)} |")
    lines += [
        "",
        "**Multiple** means the source contains a table, curve, variants, or options. It does not mean the complete curve has been digitized or that a single value applies to every variant. **Pending** is an unfilled field, not an estimate. Calculated rows show their method; planned estimation methods remain Pending until executed and validated.",
        "",
        "Fuel quantities retain the source's distinction between total and usable; an unspecified capacity stays unspecified. Empty weights and performance headlines are source examples unless stated otherwise. Manufacturer brochures can be provisional or internally inconsistent; conflict rows are excluded from model defaults until reconciled.",
        "",
        "## Catalog coverage",
        "",
        "| Catalog group | Models / applicability identified | Research coverage and remaining work |",
        "| --- | --- | --- |",
    ]
    for row in catalog["coverage"]:
        lines.append("| " + " | ".join(cell(row[key]) for key in ("group", "models", "note")) + " |")

    for section in dict.fromkeys(row["section"] for row in records):
        lines += ["", f"## {section}", "", "| Subject / variant | Data point | Value | Source / locator | Status / method or qualification |", "| --- | --- | --- | --- | --- |"]
        for row in records:
            if row["section"] != section:
                continue
            references = ", ".join(f"[{source_id}][{source_id}]" for source_id in row.get("sources", [])) or "Not acquired"
            if row.get("locator"):
                references += "; " + cell(row["locator"])
            note = row["status"] + (": " + row["note"] if row.get("note") else "")
            lines.append("| " + " | ".join((cell(row["subject"]), cell(row["point"]), cell(row["value"]), references, cell(note))) + " |")

    lines += ["", "## Source register", "", "Documents are linked rather than republished. A retrieved copy is not proof that it is the latest controlling revision. Revision/applicability must be checked when creating a model. Source hashes, where present in the JSON, identify the PDF inspected during this research pass.", "", "| ID | Source | Publisher / document type | Applicability / access notes |", "| --- | --- | --- | --- |"]
    for source_id, source in sources.items():
        lines.append("| " + " | ".join((source_id, f"[{cell(source['title'])}][{source_id}]", cell(source["publisher"] + " / " + source["kind"]), cell(source.get("note", "")))) + " |")
    lines += ["", "## Updating this register", "", "Edit [catalog.json](catalog.json), then run `python3 scripts/render_data_readme.py` from the repository root. Keep each source, exact applicability, status, units, and estimation method with the observation. Mark chart extraction separately from locating its source.", ""]
    for source_id, source in sources.items():
        lines.append(f"[{source_id}]: {source['url']}")
    OUTPUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    render_gaps(catalog)
    print(f"Rendered {len(records)} rows from {len(sources)} sources to {OUTPUT.relative_to(ROOT)}")


def render_gaps(catalog):
    gaps = json.loads((ROOT / "data" / "gap-resolutions.json").read_text(encoding="utf-8"))
    missing = {row["id"] for row in catalog["records"] if row["status"] == "Missing"}
    ids = [item["recordId"] for item in gaps["items"]]
    if len(ids) != len(set(ids)) or set(ids) != missing:
        raise ValueError("Every missing research row must have exactly one gap treatment")
    lines = ["# Gap treatments and remaining evidence", "", "[Calculator overview](../README.md) · [Methods](METHODS.md) · [Research table](README.md)", "", gaps["note"], "", "Sourcing, an explicit estimate, a required input and an unsupported result are different outcomes. Full-catalog data acquisition is still incomplete. Actual aircraft weighing records, installation measurements, manufacturer compatibility findings and validated spin/flutter evidence cannot be created by the calculator.", "", f"The register assigns treatments to **{len(ids)} missing-data topics**. See [catalog coverage](../docs/CATALOG_COVERAGE.md) for the available configurations and [advanced analyses](../docs/ADVANCED_PERFORMANCE.md) for their assumptions.", "", "| Subject / data point | Treatment | Action / implemented method | Remaining input or evidence |", "| --- | --- | --- | --- |"]
    for item in gaps["items"]:
        for path in item["implementedBy"]:
            if not (ROOT / path).exists():
                raise ValueError(f"Unknown implementation file: {path}")
        files = " ".join(f"[{Path(path).name}](../{path})" for path in item["implementedBy"])
        action = item["action"] + (" " + files if files else "")
        values = [item["subject"] + " — " + item["point"], item["treatment"], action, item["remaining"]]
        lines.append("| " + " | ".join(cell(value) for value in values) + " |")
    lines += ["", "## Next acquisition priorities", "", "1. Exact engine-suffix power/fuel maps and commercial propeller operating data, with supported domains and compatibility findings.", "2. Remaining model/serial loading, fuel options, usable quantities, airspeed calibrations and operating limits; preserve historical/prototype records separately.", "3. Actual installation component weights, CGs and mount/firewall/flange drawings; actual empty aircraft weight/moment comes from the owner’s records.", "4. Independent cruise/climb/fuel/glide points across weight, altitude, temperature, power and configuration.", "5. Extend handbook coverage beyond the Cessna 152, 172R and 172S. Check the runway force model against independent results for modified installations.", "", "Edit [gap-resolutions.json](gap-resolutions.json) and the research register, then run `python3 scripts/render_data_readme.py` from the repository root to regenerate both reports.", ""]
    (ROOT / "data" / "GAPS.md").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    render()
