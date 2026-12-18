/** Tuntiennuste ja luonnonlumi Ilmatieteen laitoksen avoimesta datasta (CC BY 4.0). */

// Ennustehila on noin 2,5 km, joten yksi piste riittää rinteille.
const LAT = 60.634;
const LON = 24.836;
const HOUR = 3_600_000;
const MAX_AGE = 3 * HOUR;
const MAX_SNOW_AGE = 6 * HOUR;
// Lähin lumensyvyyttä mittaava sääasema, noin 5 km rinteiltä.
const STATION = { id: "101130", name: "Hyvinkää Hyvinkäänkylä" };

const SYMBOLS: Record<number, [condition: string, fi: string]> = {
  1: ["sunny", "Selkeää"], 2: ["partlycloudy", "Puolipilvistä"], 3: ["cloudy", "Pilvistä"],
  21: ["rainy", "Heikkoja sadekuuroja"], 22: ["rainy", "Sadekuuroja"], 23: ["pouring", "Voimakkaita sadekuuroja"],
  31: ["rainy", "Heikkoa vesisadetta"], 32: ["rainy", "Vesisadetta"], 33: ["pouring", "Voimakasta vesisadetta"],
  41: ["snowy", "Heikkoja lumikuuroja"], 42: ["snowy", "Lumikuuroja"], 43: ["snowy", "Voimakkaita lumikuuroja"],
  51: ["snowy", "Heikkoa lumisadetta"], 52: ["snowy", "Lumisadetta"], 53: ["snowy", "Voimakasta lumisadetta"],
  61: ["lightning-rainy", "Ukkoskuuroja"], 62: ["lightning-rainy", "Voimakkaita ukkoskuuroja"],
  63: ["lightning", "Ukkosta"], 64: ["lightning", "Voimakasta ukkosta"],
  71: ["snowy-rainy", "Heikkoja räntäkuuroja"], 72: ["snowy-rainy", "Räntäkuuroja"], 73: ["snowy-rainy", "Voimakkaita räntäkuuroja"],
  81: ["snowy-rainy", "Heikkoa räntäsadetta"], 82: ["snowy-rainy", "Räntäsadetta"], 83: ["snowy-rainy", "Voimakasta räntäsadetta"],
  91: ["fog", "Utua"], 92: ["fog", "Sumua"],
};

/** Yhden tunnin ennuste. */
export interface Hour {
  time: string;
  temperature: number;
  symbol: number | null;
  feels_like: number | null;
  wind: number | null;
  gust: number | null;
  precipitation_probability: number | null;
}
/** Luonnonlumi sääasemalla, ei rinteillä. */
export interface Snow {
  time: string;
  depth: number;
  station: string;
}
export interface Weather {
  time: string;
  temperature: number;
  condition: string | null;
  description: string | null;
}

const iso = (ms: number) => new Date(ms).toISOString().replace(".000", "");
const wfs = (params: Record<string, string>) =>
  `https://opendata.fmi.fi/wfs?${new URLSearchParams({ service: "WFS", version: "2.0.0", request: "getFeature", timestep: "60", ...params })}`;

export function forecastUrl(now: Date): string {
  const start = Math.floor(now.getTime() / HOUR) * HOUR;
  return wfs({
    storedquery_id: "fmi::forecast::edited::weather::scandinavia::point::simple",
    latlon: `${LAT},${LON}`, parameters: "Temperature,WeatherSymbol3,FeelsLike,WindSpeedMS,HourlyMaximumGust,PoP",
    starttime: iso(start), endtime: iso(start + 24 * HOUR),
  });
}

export function snowUrl(now: Date): string {
  const end = Math.floor(now.getTime() / HOUR) * HOUR;
  return wfs({
    storedquery_id: "fmi::observations::weather::simple", fmisid: STATION.id, parameters: "snow_aws",
    starttime: iso(end - MAX_SNOW_AGE), endtime: iso(end),
  });
}

/** Onko aurinko horisontin yläpuolella (tarkkuus muutama minuutti riittää kuvakkeelle). */
export function sunIsUp(now: Date): boolean {
  const rad = Math.PI / 180;
  const days = now.getTime() / 86_400_000 - 10957.5; // J2000
  const g = (357.529 + 0.98560028 * days) * rad;
  const l = (280.459 + 0.98564736 * days + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = 23.439 * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const dec = Math.asin(Math.sin(e) * Math.sin(l));
  const sidereal = (280.46062 + 360.98564737 * days + LON) * rad;
  const altitude = Math.asin(
    Math.sin(LAT * rad) * Math.sin(dec) + Math.cos(LAT * rad) * Math.cos(dec) * Math.cos(sidereal - ra),
  );
  return altitude > -0.833 * rad;
}

/** Vastauksen arvot ajanhetkittäin, vanhin ensin. Puuttuvat arvot (NaN) jätetään pois. */
function rows(xml: string): [time: string, values: Record<string, number>][] {
  if (!xml.includes("FeatureCollection")) throw new Error("FMI palautti virheen");
  const found = new Map<string, Record<string, number>>();
  for (const m of xml.matchAll(/<BsWfs:BsWfsElement\b[\s\S]*?<\/BsWfs:BsWfsElement>/g)) {
    const field = (name: string) => new RegExp(`<BsWfs:${name}>\\s*([^<]*?)\\s*</`).exec(m[0])?.[1];
    const time = field("Time");
    const name = field("ParameterName");
    const raw = field("ParameterValue");
    if (!time || !name || !raw || Number.isNaN(Number(raw))) continue;
    found.set(time, { ...found.get(time), [name]: Number(raw) });
  }
  return [...found].sort(([a], [b]) => Date.parse(a) - Date.parse(b));
}

export function parseForecast(xml: string): Hour[] {
  return rows(xml).flatMap(([time, v]) =>
    v.Temperature === undefined ? [] : [{
      time, temperature: v.Temperature, symbol: v.WeatherSymbol3 ?? null, feels_like: v.FeelsLike ?? null,
      wind: v.WindSpeedMS ?? null, gust: v.HourlyMaximumGust ?? null, precipitation_probability: v.PoP ?? null,
    }]);
}

/** Uusin lumensyvyys. FMI merkitsee lumettoman maan arvolla -1. */
export function parseSnow(xml: string): Snow | null {
  const last = rows(xml).findLast(([, v]) => v.snow_aws !== undefined);
  return last ? { time: last[0], depth: Math.max(0, last[1].snow_aws!), station: STATION.name } : null;
}

export function freshSnow(snow: Snow | null | undefined, now: Date): Snow | null {
  return snow && now.getTime() - Date.parse(snow.time) <= MAX_SNOW_AGE ? snow : null;
}

/** Nykyhetkeä lähin ennustetunti, tai null jos tuoretta ei ole. */
export function currentWeather(hours: Hour[], now: Date): Weather | null {
  const distance = (h: Hour) => Math.abs(Date.parse(h.time) - now.getTime());
  const hour = [...hours].sort((a, b) => distance(a) - distance(b))[0];
  if (!hour || distance(hour) > MAX_AGE) return null;
  let [condition, description] = SYMBOLS[hour.symbol ?? -1] ?? [null, null];
  if (condition === "sunny" && !sunIsUp(now)) condition = "clear-night";
  if (condition === "partlycloudy" && !sunIsUp(now)) condition = "partlycloudy-night";
  return { time: hour.time, temperature: Math.round(hour.temperature * 10) / 10, condition, description };
}
