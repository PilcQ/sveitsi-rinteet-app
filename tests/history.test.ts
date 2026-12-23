import { expect, test } from "vitest";
import { record, withChange } from "../src/history";

const status = (lifts: number, slopes: number | null) =>
  ({ lifts: { open: lifts, total: 5 }, slopes: slopes === null ? null : { open: slopes, total: 10 }, today: null }) as never;
const slopes = (open: number) => ({ open, total: 10 });

test("muutos edelliseen aukiolopäivään", () => {
  let counts = record({}, "2026-12-23", status(3, 4));
  expect(withChange(counts, "slopes", slopes(4), "2026-12-23")).toEqual(slopes(4)); // ensimmäinen päivä
  counts = record(counts, "2026-12-26", status(3, 5));
  expect(withChange(counts, "slopes", slopes(5), "2026-12-26")).toEqual({ ...slopes(5), change: 1, since: "2026-12-23" });
  counts = record(counts, "2026-12-27", status(2, 5));
  expect(Object.keys(counts)).toEqual(["2026-12-26", "2026-12-27"]);
  expect(withChange(counts, "lifts", { open: 2, total: 5 }, "2026-12-27")).toMatchObject({ change: -1, since: "2026-12-26" });
  expect(withChange(counts, "lifts", null, "2026-12-27")).toBeNull();
});
test("puuttuva laskuri ei poista päivän tietoa", () => {
  expect(record(record({}, "2026-12-23", status(3, 4)), "2026-12-23", status(3, null))).toEqual({ "2026-12-23": { lifts: 3, slopes: 4 } });
});
test("pitkän tauon yli ei verrata", () => {
  expect(withChange(record({}, "2026-12-23", status(3, 4)), "slopes", slopes(2), "2027-01-07")).toEqual(slopes(2));
});
