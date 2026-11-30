import { describe, expect, it } from "vitest";
import { scaleUtc } from "d3-scale";

describe("test setup", () => {
  it("runs Vitest and resolves runtime dependencies", () => {
    const x = scaleUtc()
      .domain([new Date(Date.UTC(2026, 0, 1)), new Date(Date.UTC(2026, 0, 11))])
      .range([0, 100]);
    expect(x(new Date(Date.UTC(2026, 0, 6)))).toBe(50);
  });
});
