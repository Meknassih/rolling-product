import { describe, expect, it } from "vitest";
import { createDefaultScenario } from "@/lib/engine/defaults";
import type { Scenario } from "@/lib/engine/types";
import { buildExport, exportFileName, parseImport } from "../importExport";

let n = 0;
const newId = () => `new${++n}`;

function scenario(id: string, name?: string): Scenario {
  const s = createDefaultScenario("2026-01-01", { id, now: "2026-01-01T00:00:00.000Z" });
  return name ? { ...s, name } : s;
}

const file = (scenarios: unknown[]) => JSON.stringify({ app: "rolling-product", schemaVersion: 1, exportedAt: "x", scenarios });

describe("export", () => {
  it("builds the export envelope and the file name", () => {
    const s = [scenario("a")];
    expect(buildExport(s, "2026-11-30T10:00:00.000Z")).toEqual({
      app: "rolling-product",
      schemaVersion: 1,
      exportedAt: "2026-11-30T10:00:00.000Z",
      scenarios: s,
    });
    expect(exportFileName("2026-11-30")).toBe("rolling-product-2026-11-30.json");
  });

  it("round-trips through import", () => {
    const s = [scenario("a", "Base"), scenario("b")];
    const r = parseImport(JSON.stringify(buildExport(s, "x")), [], newId);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.scenarios.map((x) => ({ ...x, id: "" }))).toEqual(s.map((x) => ({ ...x, id: "" })));
  });
});

describe("import", () => {
  it("gives imported scenarios new ids", () => {
    const r = parseImport(file([scenario("a")]), [scenario("a")], newId);
    expect(r.ok && r.scenarios[0].id).not.toBe("a");
  });

  it('adds "(imported)" to names already used, including within the file', () => {
    const r = parseImport(file([scenario("x", "Base"), scenario("y", "Base"), scenario("z", "Other"), scenario("w")]), [scenario("a", "Base")], newId);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.scenarios.map((s) => s.name)).toEqual(["Base (imported)", "Base (imported) (imported)", "Other", undefined]);
  });

  it("lists the failing fields and imports nothing on failure", () => {
    const bad = { ...scenario("b"), settings: { ...scenario("b").settings, horizonMonths: 99 } };
    const r = parseImport(file([scenario("a"), bad]), [], newId);
    expect(r).toEqual({ ok: false, errors: [expect.objectContaining({ path: "scenarios.1.settings.horizonMonths" })] });
  });

  it("rejects non-JSON, foreign files, newer versions and empty files", () => {
    expect(parseImport("{nope", [], newId)).toMatchObject({ ok: false, errors: [{ path: "(file)" }] });
    expect(parseImport(JSON.stringify({ app: "other", schemaVersion: 1, exportedAt: "x", scenarios: [] }), [], newId)).toMatchObject({
      ok: false,
      errors: [{ path: "app" }],
    });
    expect(parseImport(JSON.stringify({ app: "rolling-product", schemaVersion: 2, exportedAt: "x", scenarios: [] }), [], newId).ok).toBe(false);
    expect(parseImport(file([]), [], newId)).toMatchObject({ ok: false, errors: [{ path: "scenarios" }] });
  });
});
