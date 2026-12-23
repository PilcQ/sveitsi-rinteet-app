import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { handleStatus } from "../src/index";
import { localTime, type ApiStatus } from "../src/status";
// @ts-expect-error selaimen tiedosto ilman tyyppejä
import { toStates } from "../public/state.js";

const load = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8");
const PAGES: [string, string][] = [["/rinteet/", "rinteet.html"], ["/ota-yhteytta/", "ota-yhteytta.html"], ["/wp-json/", "posts.json"], ["radiation", "fmi-uv-joulukuu.xml"], ["opendata.fmi.fi", "fmi.xml"]];

function setup() {
  const store = new Map<string, string>();
  const kv = {
    get: async (k: string) => JSON.parse(store.get(k) ?? "null"),
    put: async (k: string, v: string) => void store.set(k, v),
  } as unknown as KVNamespace;
  const calls: string[] = [];
  const broken = new Set<string>();
  const fetcher = (async (url: string) => {
    calls.push(url);
    const [part, file] = PAGES.find(([p]) => url.includes(p))!;
    return broken.has(part) ? new Response("", { status: 503 }) : new Response(load(file));
  }) as unknown as typeof fetch;
  const at = async (iso: string) => {
    const resp = await handleStatus(kv, new Date(iso), fetcher);
    return { resp, body: (await resp.json()) as ApiStatus };
  };
  return { calls, broken, at };
}

test("koko vastaus", async () => {
  const { body } = await setup().at("2026-12-18T10:00:00Z");
  expect(body.lifts).toEqual({ open: 2, total: 5 });
  expect(body.days[0]).toMatchObject({ date: "2026-12-18", hours: "16–20", open: true, opens: "2026-12-18T14:00:00.000Z", closes: "2026-12-18T18:00:00.000Z" });
  expect(body.days[6]).toMatchObject({ date: "2026-12-24", hours: "Suljettu", open: false, note: "Jouluaatto", source: "poikkeus" });
  expect(body.days).toHaveLength(9);
  expect(body.news!.title).toBe("Joulunajan aukiolot");
  expect(body.weather).toBeNull(); // testiaineiston ennuste on vanha
});

test("lähteitä haetaan harvoin", async () => {
  const { calls, at } = setup();
  await at("2026-12-18T10:00:00Z");
  expect(calls).toHaveLength(6);
  await at("2026-12-18T10:09:00Z");
  expect(calls).toHaveLength(6);
  await at("2026-12-18T10:11:00Z");
  expect(calls).toHaveLength(7);
  await at("2026-12-18T11:01:00Z");
  expect(calls).toHaveLength(13);
});

test("häiriössä näytetään edellinen tieto ja sen aika", async () => {
  const { calls, broken, at } = setup();
  await at("2026-12-18T10:00:00Z");
  PAGES.forEach(([p]) => broken.add(p));
  const { resp, body } = await at("2026-12-18T11:30:00Z");
  expect(resp.status).toBe(200);
  expect(body.updated).toBe("2026-12-18T10:00:00.000Z");
  expect(body.days[0]!.hours).toBe("16–20");
  const count = calls.length;
  await at("2026-12-18T11:31:00Z"); // ei heti uutta yritystä
  expect(calls).toHaveLength(count);
  broken.clear();
  expect((await at("2026-12-18T11:34:00Z")).body.updated).toBe("2026-12-18T11:34:00.000Z");
});

test("ilman yhtään onnistunutta hakua 503", async () => {
  const { broken, at } = setup();
  broken.add("/rinteet/");
  expect((await at("2026-12-18T10:00:00Z")).resp.status).toBe(503);
});

test("kesäaika", () => {
  expect(localTime("2026-12-18", 16 * 60).toISOString()).toBe("2026-12-18T14:00:00.000Z");
  expect(localTime("2026-04-18", 16 * 60).toISOString()).toBe("2026-04-18T13:00:00.000Z");
  expect(localTime("2026-03-29", 10 * 60).toISOString()).toBe("2026-03-29T07:00:00.000Z");
});

test("kortin tilat", async () => {
  const { body } = await setup().at("2026-12-18T10:00:00Z");
  const open = (iso: string) => toStates(body, new Date(iso))["binary_sensor.sveitsi_auki_nyt"].state;
  expect(open("2026-12-18T13:59:00Z")).toBe("off");
  expect(open("2026-12-18T14:00:00Z")).toBe("on");
  expect(open("2026-12-18T18:00:00Z")).toBe("off");
  expect(toStates(body, new Date("2026-12-18T12:00:00Z"))["sensor.sveitsi_hissit"].state).toBe("2");

  // Puhelimeen jäänyt eilinen tieto: oikea päivä, ei vanhoja hissimääriä.
  const next = toStates(body, new Date("2026-12-19T09:00:00Z"));
  expect(next["sensor.sveitsi_aukiolo_tanaan"].attributes.date).toBe("2026-12-19");
  expect(next["sensor.sveitsi_hissit"].state).toBe("unavailable");
  expect(toStates(body, new Date("2027-02-01T09:00:00Z"))["sensor.sveitsi_aukiolo_tanaan"].state).toBe("unknown");
});

test("ennuste ja lumi kortille", async () => {
  const now = new Date("2026-12-15T10:10:00Z");
  const { body } = await setup().at(now.toISOString());
  expect(body.forecast).toHaveLength(4);
  // Viikkonäkymän päiväennuste: fixturessa on ennustetta vain tälle päivälle.
  expect(body.days[0].weather).toMatchObject({ condition: "cloudy" });
  expect(body.days.slice(1, 7).every((d) => d.weather === null)).toBe(true);
  expect(toStates(body, now)["sensor.sveitsi_aukiolo_tanaan"].attributes.week[0].weather.condition).toBe("cloudy");
  const states = toStates(body, now);
  expect(states["sensor.sveitsi_lampotila"].attributes.forecast[1].gust).toBe(5.7);
  expect(states["sensor.sveitsi_luonnonlumi"]).toMatchObject({ state: "8", attributes: { station: "Hyvinkää Hyvinkäänkylä" } });
  expect(toStates(body, new Date("2026-12-15T16:00:00Z"))["sensor.sveitsi_luonnonlumi"]).toBeUndefined();
});

test("UV-indeksi säätietoihin", async () => {
  const now = new Date("2026-12-15T10:10:00Z");
  const { body } = await setup().at(now.toISOString());
  expect(body.weather).toMatchObject({ temperature: -6.8, uvIndex: 0 });
  expect(toStates(body, now)["sensor.sveitsi_lampotila"].attributes.uv_index).toBe(0);
});

test("UV-haun virhe ei kaada säätä", async () => {
  const now = new Date("2026-12-15T10:10:00Z");
  const { broken, at } = setup();
  broken.add("radiation");
  const { body } = await at(now.toISOString());
  expect(body.weather).toMatchObject({ temperature: -6.8, uvIndex: null });
  expect(body.forecast).toHaveLength(4);
  expect(toStates(body, now)["sensor.sveitsi_lampotila"].attributes.uv_index).toBeNull();
});

test("vanhaa tiedotetta ei näytetä", async () => {
  expect((await setup().at("2027-01-24T10:00:00Z")).body.news).not.toBeNull();
  expect((await setup().at("2027-01-25T10:00:00Z")).body.news).toBeNull();
});

test("päivän sää tunneittain", async () => {
  const { body } = await setup().at("2026-12-15T10:10:00Z");
  expect(body.days[0]!.hourly!.map((h) => h.precipitation_probability)).toEqual([35, 20]);
  expect(Object.keys(body.days[0]!.hourly![0]!)).toEqual(["time", "condition", "temperature", "precipitation_probability"]);
  expect(body.days[1]!.hourly).toEqual([]);
});

test("muutos edelliseen aukiolopäivään kortille", async () => {
  const { at } = setup();
  expect((await at("2026-12-17T15:00:00Z")).body.slopes).toEqual({ open: 2, total: 10 });
  const { body } = await at("2026-12-18T15:00:00Z");
  expect(body.slopes).toEqual({ open: 2, total: 10, change: 0, since: "2026-12-17" });
  expect(toStates(body, new Date("2026-12-18T15:01:00Z"))["sensor.sveitsi_rinteet"].attributes).toEqual({ total: 10, change: 0, change_since: "2026-12-17" });
});

test("suljettuna aikana määriä ei tallenneta vertailuun", async () => {
  const { at } = setup();
  await at("2026-12-17T20:00:00Z");
  expect((await at("2026-12-18T15:00:00Z")).body.slopes).toEqual({ open: 2, total: 10 });
});
