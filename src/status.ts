/** Hakee ja yhdistää tiedot. Sama tila palvelee kaikkia käyttäjiä, joten lähteitä haetaan harvoin. */

import {
  addDays, hoursFor, hoursText, HOURS_URL, latestNews, parsePosts, parseSlopesPage, parseWeeklyHours, POSTS_URL, SLOPES_URL,
  type Exceptions, type Hours, type News, type Post, type SlopeStatus, type Weekly,
} from "./parser";
import {
  currentWeather, dayHours, daySummary, forecastUrl, freshSnow, parseForecast, parseSnow, parseUv, snowUrl, uvUrl, type DayHour, type DayWeather, type Hour, type Snow, type Uv, type Weather,
} from "./weather";
import { record, withChange, type CounterChange, type Counts } from "./history";

const MINUTE = 60_000;
export const STATUS_INTERVAL = 10 * MINUTE;
const SCHEDULE_INTERVAL = 60 * MINUTE;
const WEATHER_INTERVAL = 30 * MINUTE;
/** Virheen jälkeen lähdettä ei yritetä heti uudelleen. */
const RETRY_INTERVAL = 3 * MINUTE;
const USER_AGENT = "SveitsiRinteetApp/1.0 (+https://github.com/PilcQ/sveitsi-rinteet-app)";
const TIME_ZONE = "Europe/Helsinki";
const DAYS = 9;
const NEWS_DAYS = 45;
const HOUR = 60 * MINUTE;
/** Viikkonäkymän sää lasketaan näille päiville. */
const WEEK_DAYS = 7;
/** Suljetun päivän sää lasketaan päiväsaikaan, klo 10–18. */
const DAYTIME = [10 * 60, 18 * 60] as const;
/** status.json sisältää tuntiennusteen vuorokaudeksi. Päiväennusteet ovat päivien tiedoissa. */
const FORECAST_HOURS = 24;

/** Hakujen välillä säilytettävä tila. */
export interface State {
  status?: SlopeStatus;
  statusAt?: number;
  weekly?: Weekly;
  exceptions?: Exceptions;
  scheduleAt?: number;
  news?: News | null;
  forecast?: Hour[];
  snow?: Snow | null;
  uv?: Uv | null;
  /** Aukiolopäivien hissi- ja rinnemäärät muutoksen laskemiseen. */
  counts?: Counts;
  /** Seuraava sallittu yritys lähteittäin. */
  next: { status: number; schedule: number; weather: number; snow: number };
}
export interface Day {
  date: string;
  hours: string | null;
  open: boolean | null;
  opens: string | null;
  closes: string | null;
  source: string | null;
  note: string | null;
  link: string | null;
  /** Päivän sää aukioloajalta (suljettuna klo 10–18). Vain viikon päiville, joille ennuste riittää. */
  weather?: DayWeather | null;
  /** Saman aikavälin tunnit. */
  hourly?: DayHour[];
}
/** status.json */
export interface ApiStatus {
  updated: string;
  lifts: CounterChange | null;
  slopes: CounterChange | null;
  days: Day[];
  /** Hiihtokeskuksen uusin tiedote, enintään NEWS_DAYS vanha. */
  news: News | null;
  weather: Weather | null;
  /** Seuraavan vuorokauden tunnit: kortti valitsee niistä avaamishetken tai kuluvan tunnin. */
  forecast: Hour[];
  snow: Snow | null;
}

export function localDate(now: Date): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: TIME_ZONE, dateStyle: "short" }).format(now);
}

/** Paikallinen päivä ja minuutit keskiyöstä → UTC-aika, kesäaika huomioiden. */
export function localTime(day: string, minutes: number): Date {
  const guess = Date.parse(`${day}T00:00:00Z`) + minutes * MINUTE;
  const local = new Intl.DateTimeFormat("sv-SE", { timeZone: TIME_ZONE, dateStyle: "short", timeStyle: "medium" }).format(guess);
  const offset = Date.parse(`${local.replace(" ", "T")}Z`) - guess;
  return new Date(guess - offset);
}

function toDay(date: string, hours: Hours | null): Day {
  const open = hours ? hours.opens !== null && hours.closes !== null : null;
  // Sulkemisaika 00 tarkoittaa seuraavan päivän alkua.
  const closes = open ? hours!.closes! + (hours!.closes! <= hours!.opens! ? 24 * 60 : 0) : 0;
  return {
    date,
    hours: hours ? hoursText(hours) : null,
    open,
    opens: open ? localTime(date, hours!.opens!).toISOString() : null,
    closes: open ? localTime(date, closes).toISOString() : null,
    source: hours?.source ?? null,
    note: hours?.note ?? null,
    link: hours?.link ?? null,
  };
}

async function get(fetcher: typeof fetch, url: string): Promise<Response> {
  const resp = await fetcher(url, {
    headers: { "User-Agent": USER_AGENT, "Accept-Language": "fi" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!resp.ok) throw new Error(`${url} palautti HTTP ${resp.status}`);
  return resp;
}

export function emptyState(): State {
  return { next: { status: 0, schedule: 0, weather: 0, snow: 0 } };
}

/** Päivittää vanhentuneet osat. Virheessä edellinen tieto jää voimaan. Palauttaa, muuttuiko tila. */
export async function refresh(state: State, now: Date, fetcher: typeof fetch): Promise<boolean> {
  const t = now.getTime();
  const jobs: Promise<void>[] = [];
  const run = (key: keyof State["next"], interval: number, what: string, job: () => Promise<void>) => {
    if (t < state.next[key]) return;
    jobs.push(
      job().then(
        () => void (state.next[key] = t + interval),
        (err: unknown) => {
          state.next[key] = t + Math.min(interval, RETRY_INTERVAL);
          console.warn(JSON.stringify({ message: "source failed", source: what, error: String(err) }));
        },
      ),
    );
  };
  run("status", STATUS_INTERVAL, "rinteet", async () => {
    state.status = parseSlopesPage(await (await get(fetcher, SLOPES_URL)).text());
    state.statusAt = t;
  });
  run("schedule", SCHEDULE_INTERVAL, "aukiolot", async () => {
    const [weekly, posts] = await Promise.allSettled([
      get(fetcher, HOURS_URL).then(async (r) => parseWeeklyHours(await r.text())),
      get(fetcher, POSTS_URL).then(async (r) => {
        const data: unknown = await r.json();
        if (!Array.isArray(data)) throw new Error("Tiedotteiden vastaus ei ollut lista");
        return { exceptions: parsePosts(data as Post[]), news: latestNews(data as Post[]) };
      }),
    ]);
    if (weekly.status === "fulfilled") state.weekly = weekly.value;
    if (posts.status === "fulfilled") {
      const today = localDate(now);
      state.exceptions = Object.fromEntries(Object.entries(posts.value.exceptions).filter(([day]) => day >= today));
      state.news = posts.value.news;
    }
    if (weekly.status === "rejected") throw weekly.reason;
    if (posts.status === "rejected") throw posts.reason;
    state.scheduleAt = t;
  });
  run("weather", WEATHER_INTERVAL, "sää", async () => {
    // UV haetaan rinnakkain. Sen puuttuminen tai virhe ei kaada säähakua: UV jää silloin tyhjäksi.
    const [forecast, uv] = await Promise.all([
      get(fetcher, forecastUrl(now)).then(async (r) => parseForecast(await r.text())),
      get(fetcher, uvUrl(now)).then(async (r) => parseUv(await r.text())).catch((err: unknown) => {
        console.warn(JSON.stringify({ message: "source failed", source: "uv", error: String(err) }));
        return null;
      }),
    ]);
    state.forecast = forecast;
    state.uv = uv;
  });
  run("snow", WEATHER_INTERVAL, "lumi", async () => {
    state.snow = parseSnow(await (await get(fetcher, snowUrl(now))).text());
  });
  await Promise.all(jobs);
  if (state.statusAt === t) recordCounts(state, now);
  return jobs.length > 0;
}

/** Tallentaa määrät vain aukioloaikana: silloin ne kertovat, mitä sinä päivänä oli auki. */
function recordCounts(state: State, now: Date): void {
  const today = localDate(now);
  const day = toDay(today, hoursFor(today, state.weekly ?? {}, state.exceptions ?? {}, state.status!.today, today));
  if (day.opens && day.closes && now >= new Date(day.opens) && now < new Date(day.closes)) {
    state.counts = record(state.counts ?? {}, today, state.status!);
  }
}

/** Vastaus sovellukselle, tai null jos rinnetilannetta ei ole saatu kertaakaan. */
export function toApi(state: State, now: Date): ApiStatus | null {
  if (!state.status || !state.statusAt) return null;
  const today = localDate(now);
  const headerDay = localDate(new Date(state.statusAt));
  const days = Array.from({ length: DAYS }, (_, i) => {
    const day = addDays(today, i);
    return toDay(day, hoursFor(day, state.weekly ?? {}, state.exceptions ?? {}, state.status!.today, headerDay));
  });
  const forecast = state.forecast ?? [];
  days.slice(0, WEEK_DAYS).forEach((d, i) => {
    let start = d.opens ? Date.parse(d.opens) : localTime(d.date, DAYTIME[0]).getTime();
    let end = d.closes ? Date.parse(d.closes) : localTime(d.date, DAYTIME[1]).getTime();
    let weather = daySummary(forecast, start, end);
    // Tämän päivän aukiolo on jo ohi: näytetään loppuillan sää.
    if (!weather && i === 0) {
      [start, end] = [now.getTime(), localTime(d.date, 24 * 60).getTime()];
      weather = daySummary(forecast, start, end);
    }
    d.weather = weather;
    d.hourly = dayHours(forecast, start, end);
  });
  const weather = currentWeather(forecast, now, state.uv ?? null);
  const first = Date.parse(weather?.time ?? now.toISOString());
  return {
    updated: new Date(state.statusAt).toISOString(),
    lifts: withChange(state.counts ?? {}, "lifts", state.status.lifts, headerDay),
    slopes: withChange(state.counts ?? {}, "slopes", state.status.slopes, headerDay),
    days,
    news: state.news && state.news.date >= addDays(today, -NEWS_DAYS) ? state.news : null,
    weather,
    forecast: forecast.filter((h) => Date.parse(h.time) < first + FORECAST_HOURS * HOUR),
    snow: freshSnow(state.snow, now),
  };
}
