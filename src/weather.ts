/** Tuntiennuste ja luonnonlumi Ilmatieteen laitoksen avoimesta datasta (CC BY 4.0). */

// Ennustehila on noin 2,5 km, joten yksi piste riittää rinteille.
const LAT = 60.634;
const LON = 24.836;
const HOUR = 3_600_000;
const MAX_AGE = 3 * HOUR;
const MAX_SNOW_AGE = 6 * HOUR;
// Viikkonäkymän päiväennusteisiin haetaan 8 vuorokautta. FMI:n ennuste ulottuu noin 10 vuorokauteen.
const FORECAST_HOURS = 8 * 24;
// Sadetta näytetään päivän kuvakkeena, jos sitä on ainakin näin suuressa osassa tunneista.
const PRECIP_SHARE = 0.25;
// Lähin lumensyvyyttä mittaava sääasema, noin 5 km rinteiltä.
const STATION = { id: "101130", name: "Hyvinkää Hyvinkäänkylä" };
// FMI:n ennusteissa UV-indeksi (UVIndex) on aina tyhjä, joten käytetään mitattua arvoa.
// Lähin UV:ta mittaava asema on Helsinki Kumpula, noin 48 km rinteiltä. UV vaihtelee alueellisesti vähän.
const UV_STATION = "101004";
const MAX_UV_AGE = HOUR;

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
/** Mitattu UV-indeksi (UVB_U, 10 minuutin keskiarvo). */
export interface Uv {
  time: string;
  value: number;
}
export interface Weather {
  time: string;
  temperature: number;
  condition: string | null;
  description: string | null;
  /** UV-indeksi kokonaislukuna, tai null jos tuoretta mittausta ei ole. */
  uvIndex: number | null;
}

const iso = (ms: number) => new Date(ms).toISOString().replace(".000", "");
const wfs = (params: Record<string, string>) =>
  `https://opendata.fmi.fi/wfs?${new URLSearchParams({ service: "WFS", version: "2.0.0", request: "getFeature", timestep: "60", ...params })}`;

export function forecastUrl(now: Date): string {
  const start = Math.floor(now.getTime() / HOUR) * HOUR;
  return wfs({
    storedquery_id: "fmi::forecast::edited::weather::scandinavia::point::simple",
    latlon: `${LAT},${LON}`, parameters: "Temperature,WeatherSymbol3,FeelsLike,WindSpeedMS,HourlyMaximumGust,PoP",
    starttime: iso(start), endtime: iso(start + FORECAST_HOURS * HOUR),
  });
}

export function snowUrl(now: Date): string {
  const end = Math.floor(now.getTime() / HOUR) * HOUR;
  return wfs({
    storedquery_id: "fmi::observations::weather::simple", fmisid: STATION.id, parameters: "snow_aws",
    starttime: iso(end - MAX_SNOW_AGE), endtime: iso(end),
  });
}

export function uvUrl(now: Date): string {
  const end = Math.floor(now.getTime() / 600_000) * 600_000;
  return wfs({
    storedquery_id: "fmi::observations::radiation::simple", fmisid: UV_STATION, parameters: "UVB_U",
    timestep: "10", starttime: iso(end - 2 * HOUR), endtime: iso(end),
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

/** Uusin UV-mittaus. */
export function parseUv(xml: string): Uv | null {
  const last = rows(xml).findLast(([, v]) => v.UVB_U !== undefined);
  return last ? { time: last[0], value: Math.max(0, last[1].UVB_U!) } : null;
}

/** Nykyhetken UV-indeksi kokonaislukuna, tai null jos mittaus puuttuu tai on vanha. */
export function uvIndex(uv: Uv | null | undefined, now: Date): number | null {
  return uv && Math.abs(now.getTime() - Date.parse(uv.time)) <= MAX_UV_AGE ? Math.round(uv.value) : null;
}

export function freshSnow(snow: Snow | null | undefined, now: Date): Snow | null {
  return snow && now.getTime() - Date.parse(snow.time) <= MAX_SNOW_AGE ? snow : null;
}

/** Nykyhetkeä lähin ennustetunti, tai null jos tuoretta ei ole. */
export function currentWeather(hours: Hour[], now: Date, uv: Uv | null = null): Weather | null {
  const distance = (h: Hour) => Math.abs(Date.parse(h.time) - now.getTime());
  const hour = [...hours].sort((a, b) => distance(a) - distance(b))[0];
  if (!hour || distance(hour) > MAX_AGE) return null;
  const [condition, description] = SYMBOLS[hour.symbol ?? -1] ?? [null, null];
  return { time: hour.time, temperature: Math.round(hour.temperature * 10) / 10, condition: conditionAt(condition, now), description, uvIndex: uvIndex(uv, now) };
}

/** Kortin tuntirivi viikkonäkymässä. */
export interface DayHour {
  time: string;
  condition: string | null;
  temperature: number;
  precipitation_probability: number | null;
}
const NIGHT: Record<string, string> = { sunny: "clear-night", partlycloudy: "partlycloudy-night" };
/** Sääolosuhde. Pimeällä selkeä ja puolipilvinen saavat yökuvakkeen. */
const conditionAt = (condition: string | null, at: Date) => (condition && NIGHT[condition] && !sunIsUp(at) ? NIGHT[condition] : condition);

/** Tunnit aikavälillä start–end. */
export function dayHours(hours: Hour[], start: number, end: number): DayHour[] {
  return hours.filter((h) => Date.parse(h.time) >= start && Date.parse(h.time) < end).map((h) => ({
    time: h.time, condition: conditionAt(SYMBOLS[h.symbol ?? -1]?.[0] ?? null, new Date(h.time)),
    temperature: Math.round(h.temperature * 10) / 10, precipitation_probability: h.precipitation_probability,
  }));
}

/** Yhden päivän sää: kuvake ja lämpötilat. */
export interface DayWeather {
  condition: string | null;
  description: string | null;
  symbol: number | null;
  temperature: number;
  temp_min: number;
  temp_max: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const isPrecipitation = (symbol: number) => symbol >= 21 && symbol < 91;

/**
 * Päivän sää aikavälillä start–end (aukioloaika): yleisin sääsymboli ja keskilämpötila.
 * Sade voittaa, jos sitä on ainakin neljänneksessä tunneista, jotta sadepäivä ei näy pilvisenä.
 */
export function daySummary(hours: Hour[], start: number, end: number): DayWeather | null {
  const window = hours.filter((h) => Date.parse(h.time) >= start && Date.parse(h.time) < end);
  if (!window.length) return null;
  const temps = window.map((h) => h.temperature);
  const symbols = window.map((h) => h.symbol).filter((s): s is number => s !== null && s in SYMBOLS);
  let symbol: number | null = null;
  if (symbols.length) {
    const wet = symbols.filter(isPrecipitation);
    const pool = wet.length >= Math.max(1, symbols.length * PRECIP_SHARE) ? wet : symbols;
    const counts = new Map<number, number>();
    for (const s of pool) counts.set(s, (counts.get(s) ?? 0) + 1);
    symbol = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  }
  const [condition, description] = symbol !== null ? SYMBOLS[symbol]! : [null, null];
  return {
    condition, description, symbol,
    temperature: round1(temps.reduce((a, b) => a + b, 0) / temps.length),
    temp_min: round1(Math.min(...temps)),
    temp_max: round1(Math.max(...temps)),
  };
}
