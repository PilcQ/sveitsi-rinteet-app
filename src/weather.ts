/** Lämpötila ja sääsymboli Ilmatieteen laitoksen avoimesta datasta (CC BY 4.0). */

// Ennustehila on noin 2,5 km, joten yksi piste riittää rinteille.
const LAT = 60.634;
const LON = 24.836;
const MAX_AGE = 3 * 3_600_000;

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

export interface Weather {
  time: string;
  temperature: number;
  condition: string | null;
  description: string | null;
}

export function forecastUrl(now: Date): string {
  const start = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000);
  const iso = (d: Date) => d.toISOString().replace(".000", "");
  const params = new URLSearchParams({
    service: "WFS", version: "2.0.0", request: "getFeature",
    storedquery_id: "fmi::forecast::edited::weather::scandinavia::point::simple",
    latlon: `${LAT},${LON}`, parameters: "Temperature,WeatherSymbol3", timestep: "60",
    starttime: iso(start), endtime: iso(new Date(start.getTime() + 3 * 3_600_000)),
  });
  return `https://opendata.fmi.fi/wfs?${params}`;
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

/** Nykyhetkeä lähin ennustetunti, tai null jos tuoretta ei ole. */
export function parseForecast(xml: string, now: Date): Weather | null {
  const rows = new Map<string, Record<string, number>>();
  for (const m of xml.matchAll(/<BsWfs:BsWfsElement\b[\s\S]*?<\/BsWfs:BsWfsElement>/g)) {
    const field = (name: string) => new RegExp(`<BsWfs:${name}>\\s*([^<]*?)\\s*</`).exec(m[0])?.[1];
    const time = field("Time");
    const name = field("ParameterName");
    const raw = field("ParameterValue");
    if (!time || !name || !raw || Number.isNaN(Number(raw))) continue;
    rows.set(time, { ...rows.get(time), [name]: Number(raw) });
  }
  const distance = (time: string) => Math.abs(Date.parse(time) - now.getTime());
  const time = [...rows.keys()].sort((a, b) => distance(a) - distance(b))[0];
  if (!time || distance(time) > MAX_AGE) return null;
  const values = rows.get(time)!;
  if (values.Temperature === undefined) return null;
  let [condition, description] = SYMBOLS[values.WeatherSymbol3 ?? -1] ?? [null, null];
  if (condition === "sunny" && !sunIsUp(now)) condition = "clear-night";
  if (condition === "partlycloudy" && !sunIsUp(now)) condition = "partlycloudy-night";
  return { time, temperature: Math.round(values.Temperature * 10) / 10, condition, description };
}
