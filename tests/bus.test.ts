import { expect, test } from "vitest";
// @ts-expect-error selaimen tiedosto ilman tyyppejä
import { busesLeft, runsOn } from "../public/bus.js";

const ALL = { toSlopes: [{ time: "13:45", stop: "13:55" }, { time: "14:45", stop: "14:55" }, { time: "15:45", stop: "15:55" }, { time: "16:45", stop: "16:55" }], toStation: [{ time: "17:10", stop: "17:20" }, { time: "18:10", stop: "18:20" }, { time: "20:02", stop: "20:08" }] };

test("aamulla näkyvät kaikki päivän vuorot", () => {
  expect(busesLeft(new Date("2026-12-18T10:00:00+02:00"))).toEqual(ALL);
});
test("menneet vuorot jäävät pois, lähtöminuutilla vuoro näkyy vielä", () => {
  expect(busesLeft(new Date("2026-12-18T15:45:50+02:00"))).toEqual({ toSlopes: ALL.toSlopes.slice(2), toStation: ALL.toStation });
  // Paluubussi näkyy, kunnes se on ollut Golftien pysäkillä.
  expect(busesLeft(new Date("2026-12-18T17:20:30+02:00"))).toEqual({ toSlopes: [], toStation: ALL.toStation });
  expect(busesLeft(new Date("2026-12-18T17:21:00+02:00"))).toEqual({ toSlopes: [], toStation: ALL.toStation.slice(1) });
});
test("viimeisen vuoron jälkeen ei näy mitään, eikä heti puolenyön jälkeen lauantaina", () => {
  expect(busesLeft(new Date("2026-12-18T20:08:00+02:00"))!.toStation).toHaveLength(1);
  expect(busesLeft(new Date("2026-12-18T20:09:00+02:00"))).toBeNull();
  expect(busesLeft(new Date("2026-12-19T00:10:00+02:00"))).toBeNull();
});
test("kesäaika", () => {
  expect(busesLeft(new Date("2027-03-30T17:30:00+03:00"))).toEqual({ toSlopes: [], toStation: ALL.toStation.slice(1) });
});
test("viikonloput ja pyhät", () => {
  const not = ["2026-12-19", "2026-12-20", "2026-12-24", "2026-12-25", "2026-12-26", "2027-01-01", "2027-01-06", "2027-03-26", "2027-03-29", "2027-05-06"];
  for (const d of not) expect([d, runsOn(d)]).toEqual([d, false]);
  for (const d of ["2026-12-18", "2026-12-21", "2026-12-23", "2026-12-28", "2026-12-31", "2027-01-04", "2027-01-05", "2027-01-07", "2027-03-25", "2027-03-30"]) expect([d, runsOn(d)]).toEqual([d, true]);
});
test("aikataulun voimassaolon ulkopuolella ei näytetä vanhoja aikoja", () => {
  expect(runsOn("2026-08-11")).toBe(false);
  expect(runsOn("2027-05-31")).toBe(true);
  expect(runsOn("2027-06-01")).toBe(false);
});
test("rinteen ollessa kiinni ei näytetä busseja", () => {
  const now = new Date("2026-12-31T10:00:00+02:00"); // torstai: linja 8 ajaa, mutta rinne on kiinni
  const day = (date: string, open: boolean | null) => [{ date, open }];
  expect(busesLeft(now, day("2026-12-31", false))).toBeNull();
  expect(busesLeft(now, day("2026-12-31", true))).toEqual(ALL);
  expect(busesLeft(now, day("2026-12-31", null))).toEqual(ALL); // aukiolo ei tiedossa
  expect(busesLeft(now, day("2026-12-30", false))).toEqual(ALL); // puhelimeen jäänyt vanha tieto
});
