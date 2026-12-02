import test from "node:test";
import assert from "node:assert/strict";
import { axisBottom } from "d3";
import { dateAxis, pointScale } from "../src/point-axis.js";

test("categorical predictions occupy centred, equal slots inside the axis frame", () => {
  const x = pointScale([0, 2], [40, 340], { categorical: true });
  for (const [index, centre] of [90, 190, 290].entries())
    assert.ok(Math.abs(x(index) - centre) < 1e-10);
  assert.equal(pointScale([0, 0], [40, 340], { categorical: true })(0), 190);
});

test("numerical scales give both endpoints space and preserve unequal predictor distances", () => {
  for (const [low, high] of [
    [1990, 2020],
    [-4.25, 0.6],
  ]) {
    const x = pointScale([low, high], [40, 640], { nice: true });
    const mid = low + (high - low) / 4;
    assert.ok(x(low) >= 55.999999 && x(high) <= 624.000001);
    assert.ok(Math.abs((x(mid) - x(low)) / (x(high) - x(low)) - 0.25) < 1e-10);
    const y = pointScale([low, high], [260, 20], { nice: true });
    assert.ok(y(low) < 260 && y(high) > 20);
  }
  assert.equal(pointScale([3, 3], [40, 640])(3), 340);
});

test("date ticks preserve single dates, adjacent survey days and distinct intraday times", () => {
  const labels = (start, end, dateOnly) => {
    const domain = [Date.parse(start), Date.parse(end)];
    const axis = dateAxis(
      axisBottom(pointScale(domain, [40, 640])),
      domain,
      5,
      dateOnly,
    );
    return axis.tickValues().map(axis.tickFormat());
  };
  assert.deepEqual(labels("2026-04-02", "2026-04-02", true), ["2026-04-02"]);
  assert.deepEqual(labels("2026-04-01", "2026-04-03", true), [
    "2026-04-01",
    "2026-04-02",
    "2026-04-03",
  ]);
  const hours = labels("2026-04-01T10:00Z", "2026-04-01T13:00Z", false);
  assert.ok(hours.length > 1);
  assert.equal(new Set(hours).size, hours.length);
  assert.ok(hours.includes("2026-04-01 10:00"));
});
