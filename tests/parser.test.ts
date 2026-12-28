import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { hoursFor, hoursText, parseHoursText, parsePost, parsePosts, parseSlopesPage, parseWeeklyHours, type Hours, latestNews } from "../src/parser";
import { currentWeather, daySummary, forecastUrl, freshSnow, parseForecast, parseSnow, parseUv, snowUrl, sunIsUp, uvIndex, uvUrl } from "../src/weather";

const load = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8");
const SLOPES = load("rinteet.html");
const POSTS = JSON.parse(load("posts.json"));
const text = (h: Hours | null | undefined) => (h ? hoursText(h) : null);

test("laskurit ja päivän aukiolo", () => {
  const s = parseSlopesPage(SLOPES);
  expect(s.lifts).toEqual({ open: 2, total: 5 });
  expect(s.slopes).toEqual({ open: 2, total: 10 });
  expect(text(s.today)).toBe("16–20");
  expect(() => parseSlopesPage("<html><body>Huoltokatko</body></html>")).toThrow();
  expect(parseSlopesPage(SLOPES.replace("TÄNÄÄN 16 - 20", "T&Auml;N&Auml;&Auml;N SULJETTU")).today?.opens).toBeNull();
});

test("viikkoaukiolot", () => {
  const weekly = parseWeeklyHours(load("ota-yhteytta.html"));
  expect([0, 1, 2, 3, 4, 5, 6].map((i) => text(weekly[i]))).toEqual([...Array(5).fill("16–20"), "10–16", "10–16"]);
});

test.each([["16 - 20", "16–20"], ["12-20.30", "12–20.30"], ["klo 10.30–16", "10.30–16"], ["rinteet SULJETTU", "Suljettu"]])(
  "%s", (raw, expected) => expect(text(parseHoursText(raw, "sivu"))).toBe(expected),
);

test("joulutiedote", () => {
  const ex = parsePosts(POSTS);
  expect(text(ex["2026-12-24"])).toBe("Suljettu");
  expect(ex["2026-12-24"]!.note).toBe("Jouluaatto");
  expect(text(ex["2026-12-27"])).toBe("10–18");
  expect(text(ex["2027-01-01"])).toBe("Suljettu");
  expect(ex["2027-01-06"]!.note).toBe("Loppiainen");
  expect(text(ex["2026-02-16"])).toBe("10–20");
  expect(text(ex["2026-02-25"])).toBe("12–20.30");
  // Vuokraamon ja parkkipaikan aukiolot eivät ole rinteiden.
  expect(ex["2026-11-24"]).toBeUndefined();
  expect(ex["2026-04-02"]).toBeUndefined();
  expect(text(ex["2025-12-23"])).toBe("Suljettu");
});

test("vaarallinen linkki hylätään", () => {
  const post = { id: 1, date: "2026-12-01T10:00:00", link: "javascript:alert(1)", title: { rendered: "Aukiolot" }, content: { rendered: "<p>24.12. Suljettu</p>" } };
  for (const link of [post.link, "https://example.com/", "http://sveitsinhiihtokeskus.fi/x/", "https://sveitsinhiihtokeskus.fi.example.com/"]) {
    expect(parsePosts([{ ...post, link }])["2026-12-24"]).toMatchObject({ opens: null, link: null });
  }
  const link = "https://sveitsinhiihtokeskus.fi/x/";
  expect(parsePosts([{ ...post, link }])["2026-12-24"]!.link).toBe(link);
});

test("jakso vuodenvaihteen yli", () => {
  expect(Object.keys(parsePost("<p>Suljettu 31.12.2025-1.1.2026.</p>", "2025-12-30"))).toEqual(["2025-12-31", "2026-01-01"]);
});

test("tietolähteiden järjestys", () => {
  const h = (opens: number | null, source: Hours["source"]): Hours => ({ opens, closes: opens && 1200, source, note: null, link: null });
  const weekly = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((i) => [i, h(960, "viikko")]));
  const ex = { "2026-12-24": h(null, "poikkeus") };
  expect(hoursFor("2026-12-24", weekly, ex, h(960, "sivu"), "2026-12-24")!.source).toBe("poikkeus");
  expect(hoursFor("2026-12-14", weekly, ex, h(null, "sivu"), "2026-12-14")!.opens).toBeNull();
  expect(hoursFor("2026-12-14", weekly, ex, h(null, "sivu"), "2026-12-13")!.source).toBe("viikko");
});

test("sää", () => {
  const now = new Date("2026-12-15T10:20:00Z");
  const hours = parseForecast(load("fmi.xml"));
  expect(currentWeather(hours, now)).toEqual({ time: "2026-12-15T10:00:00Z", temperature: -6.8, condition: "cloudy", description: "Pilvistä", uvIndex: null });
  expect(currentWeather(hours, new Date("2026-12-16T10:00:00Z"))).toBeNull();
  expect(hours[1]).toMatchObject({ feels_like: -10.6, wind: 2.8, gust: 5.7, precipitation_probability: 12.4 });
  expect(hours).toHaveLength(4);
  expect(() => parseForecast("<ExceptionReport/>")).toThrow();
  expect(forecastUrl(now)).toContain("starttime=2026-12-15T10%3A00%3A00Z");
  expect(forecastUrl(now)).toContain("endtime=2026-12-23T10%3A00%3A00Z"); // 8 vrk viikkonäkymää varten
});

test("päivän sää", () => {
  const start = Date.parse("2026-12-20T08:00:00Z");
  const day = (symbols: number[], temps: number[]) =>
    symbols.map((symbol, i) => ({
      time: new Date(start + i * 3_600_000).toISOString().replace(".000", ""), temperature: temps[i]!, symbol,
      feels_like: null, wind: null, gust: null, precipitation_probability: null,
    }));
  const end = start + 8 * 3_600_000;
  // Yleisin symboli voittaa, kun sadetta on vähän.
  expect(daySummary(day([3, 3, 3, 3, 3, 3, 3, 51], [-2, -1, 0, 1, 2, 1, 0, -1]), start, end)).toEqual({
    condition: "cloudy", description: "Pilvistä", symbol: 3, temperature: 0, temp_min: -2, temp_max: 2,
  });
  // Sade näkyy, jos sitä on ainakin neljänneksessä tunneista.
  expect(daySummary(day([3, 3, 3, 3, 3, 3, 51, 52], Array(8).fill(0)), start, end)!.condition).toBe("snowy");
  // Aukioloajan ulkopuoliset tunnit eivät vaikuta.
  const hours = day([1, 1, 32, 32, 32, 32], [5, 5, 1, 1, 1, 1]);
  expect(daySummary(hours, start, start + 2 * 3_600_000)!.condition).toBe("sunny");
  expect(daySummary(hours, end, end + 3_600_000)).toBeNull();
});

test("aurinko Hyvinkäällä", () => {
  // Talvipäivänseisaus: nousu noin 9.25, lasku noin 15.10 Suomen aikaa.
  expect(sunIsUp(new Date("2026-12-21T07:05:00Z"))).toBe(false);
  expect(sunIsUp(new Date("2026-12-21T07:45:00Z"))).toBe(true);
  expect(sunIsUp(new Date("2026-12-21T13:00:00Z"))).toBe(true);
  expect(sunIsUp(new Date("2026-12-21T13:30:00Z"))).toBe(false);
});

test("UV-indeksi", () => {
  const uv = parseUv(load("fmi-uv.xml"));
  expect(uv).toEqual({ time: "2026-06-21T09:00:00Z", value: 5.4 });
  expect(uvIndex(uv, new Date("2026-06-21T09:05:00Z"))).toBe(5);
  expect(uvIndex({ time: "2026-06-21T12:00:00Z", value: 2.5 }, new Date("2026-06-21T12:00:00Z"))).toBe(3);
  expect(uvIndex(uv, new Date("2026-06-21T10:30:00Z"))).toBeNull(); // vanha mittaus
  expect(uvIndex(null, new Date())).toBeNull();
  // Sää saa UV:n mukaansa, kun mittaus on tuore.
  const hours = parseForecast(load("fmi.xml"));
  const now = new Date("2026-12-15T10:10:00Z");
  expect(currentWeather(hours, now, parseUv(load("fmi-uv-joulukuu.xml")))!.uvIndex).toBe(0);
  expect(currentWeather(hours, now, { time: "2026-12-15T10:10:00Z", value: 6.6 })!.uvIndex).toBe(7);
  const url = new URL(uvUrl(new Date("2026-06-21T09:07:00Z")));
  expect(url.searchParams.get("storedquery_id")).toBe("fmi::observations::radiation::simple");
  expect(url.searchParams.get("parameters")).toBe("UVB_U");
  expect(url.searchParams.get("endtime")).toBe("2026-06-21T09:00:00Z");
});

test("UV-data puuttuu", () => {
  expect(parseUv(load("fmi-uv.xml").replace(/<BsWfs:ParameterValue>[^<]*</g, "<BsWfs:ParameterValue>NaN<"))).toBeNull();
  expect(() => parseUv("<ExceptionReport/>")).toThrow();
});

test("luonnonlumi", () => {
  const snow = parseSnow(load("fmi.xml"))!; // klo 10 arvo puuttuu vielä
  expect(snow).toEqual({ time: "2026-12-15T09:00:00Z", depth: 8, station: "Hyvinkää Hyvinkäänkylä" });
  expect(parseSnow(load("fmi.xml").replace(">8.0<", ">-1.0<"))!.depth).toBe(0); // lumeton maa
  expect(parseSnow(load("fmi.xml").replaceAll("snow_aws", "muu"))).toBeNull();
  expect(freshSnow(snow, new Date("2026-12-15T15:00:00Z"))).toEqual(snow);
  expect(freshSnow(snow, new Date("2026-12-15T15:01:00Z"))).toBeNull();
  expect(snowUrl(new Date("2026-12-15T10:20:00Z"))).toContain("starttime=2026-12-15T04%3A00%3A00Z");
});

test("uusin tiedote", () => {
  const posts = JSON.parse(load("posts.json"));
  const expected = { title: "Joulunajan aukiolot", date: "2026-12-10", link: "https://sveitsinhiihtokeskus.fi/ajankohtaista/joulunajan-aukiolot-2/" };
  expect(latestNews(posts)).toEqual(expected);
  expect(latestNews([...posts].reverse())).toEqual(expected);
  const post = { id: 1, date: "2026-12-17T08:00:00", link: "https://sveitsinhiihtokeskus.fi/x/", title: { rendered: "lumi &amp; aurinko &#8211; <b>auki</b>" }, content: { rendered: "" } };
  expect(latestNews([post, ...posts])!.title).toBe("Lumi & aurinko – auki");
  expect(latestNews([{ ...post, link: "javascript:alert(1)" }])).toBeNull();
  expect(latestNews([])).toBeNull();
});
