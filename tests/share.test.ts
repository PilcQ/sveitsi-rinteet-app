import { expect, test } from "vitest";
// @ts-expect-error selaimen tiedosto ilman tyyppejä
import { shareText } from "../public/share.js";

const day = (date: string, hours: string, opens: string | null, closes: string | null) => ({ date, hours, open: !!opens, opens, closes });
const data = {
  updated: "2026-12-18T14:20:00Z",
  lifts: { open: 5, total: 5 },
  slopes: { open: 4, total: 10 },
  days: [
    day("2026-12-18", "16–20", "2026-12-18T14:00:00Z", "2026-12-18T18:00:00Z"),
    day("2026-12-19", "10–16", "2026-12-19T08:00:00Z", "2026-12-19T14:00:00Z"),
  ],
};

test("auki: hissit ja rinteet nyt", () => {
  expect(shareText(data, new Date("2026-12-18T14:30:00Z"))).toBe("Lähdetäänkö laskemaan? Hyvinkään Sveitsissä nyt auki 5/5 hissiä ja 4/10 rinnettä, tänään 16–20.");
  expect(shareText(data, new Date("2026-12-18T14:30:00Z"), false)).toBe("Shall we go skiing? Sveitsi ski centre in Hyvinkää is open now: 5/5 lifts and 4/10 slopes, today 16–20.");
});

test("ennen avaamista ei väitetä, että hissit ovat jo auki", () => {
  expect(shareText({ ...data, updated: "2026-12-18T09:20:00Z" }, new Date("2026-12-18T09:30:00Z"))).toBe("Lähdetäänkö laskemaan? Hyvinkään Sveitsi on auki tänään 16–20: 5/5 hissiä ja 4/10 rinnettä.");
});

test("sulkemisen jälkeen kerrotaan seuraava aukiolo ilman hissimääriä", () => {
  expect(shareText(data, new Date("2026-12-18T18:00:00Z"))).toBe("Lähdetäänkö laskemaan? Hyvinkään Sveitsi on auki huomenna 10–16.");
  const closed = { ...data, days: [day("2026-12-24", "Suljettu", null, null), day("2026-12-26", "10–18", "2026-12-26T08:00:00Z", "2026-12-26T16:00:00Z")] };
  expect(shareText(closed, new Date("2026-12-24T10:00:00Z"))).toBe("Lähdetäänkö laskemaan? Hyvinkään Sveitsi on auki la 26.12. 10–18.");
});

test("vanhoja, puuttuvia ja nollamääriä ei jaeta", () => {
  const now = new Date("2026-12-18T17:30:00Z"); // tieto yli 3 h vanha
  expect(shareText(data, now)).toBe("Lähdetäänkö laskemaan? Hyvinkään Sveitsi on nyt auki, tänään 16–20.");
  expect(shareText({ ...data, lifts: { open: 0, total: 5 }, slopes: null }, new Date("2026-12-18T14:30:00Z"))).toBe("Lähdetäänkö laskemaan? Hyvinkään Sveitsi on nyt auki, tänään 16–20.");
  expect(shareText(undefined, now)).toBe("Lähdetäänkö laskemaan?");
  expect(shareText({ ...data, days: [] }, now)).toBe("Lähdetäänkö laskemaan?");
});
