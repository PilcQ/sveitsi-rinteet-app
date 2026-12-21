import { expect, test, vi } from "vitest";
import { weeklyUsers } from "../public/users.js";

function memory(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}
const ok = (n: unknown) => vi.fn(async () => new Response(JSON.stringify(n), { status: 200 }));
const now = new Date("2026-12-21T08:00:00Z");

test("kirjaa käynnin kerran päivässä ja muistaa luvun", async () => {
  const s = memory();
  const f = ok(42);
  expect(await weeklyUsers(s, f, now)).toBe(42);
  expect(await weeklyUsers(s, f, now)).toBe(42);
  expect(f).toHaveBeenCalledTimes(1);
  const body = JSON.parse((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
  expect(body).toEqual({ device: s.m.get("sveitsi-device") });
  expect(Object.keys(body)).toEqual(["device"]); // vain satunnainen tunniste
  // Seuraavana päivänä kysytään uudelleen samalla tunnisteella.
  expect(await weeklyUsers(s, ok(43), new Date("2026-12-22T08:00:00Z"))).toBe(43);
});

test("virheessä näytetään edellinen luku tai ei mitään", async () => {
  const fail = vi.fn(async () => new Response("", { status: 500 }));
  expect(await weeklyUsers(memory(), fail, now)).toBeNull();
  const s = memory({ "sveitsi-users": JSON.stringify({ day: "2026-12-20", n: 7 }) });
  expect(await weeklyUsers(s, fail, now)).toBe(7);
  expect(await weeklyUsers(memory(), ok("x"), now)).toBeNull();
});

test("ilman tallennustilaa ei kirjata", async () => {
  const f = ok(1);
  const broken = { getItem: () => { throw new Error("private"); }, setItem: () => {} };
  expect(await weeklyUsers(broken, f, now)).toBeNull();
  expect(f).not.toHaveBeenCalled();
});
