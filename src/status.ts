/** Hakee ja yhdistää tiedot. Sama tila palvelee kaikkia käyttäjiä, joten lähteitä haetaan harvoin. */

import {
  addDays, hoursFor, hoursText, HOURS_URL, parsePosts, parseSlopesPage, parseWeeklyHours, POSTS_URL, SLOPES_URL,
  type Counter, type Exceptions, type Hours, type Post, type SlopeStatus, type Weekly,
} from "./parser";
import { forecastUrl, parseForecast, type Weather } from "./weather";

const MINUTE = 60_000;
export const STATUS_INTERVAL = 10 * MINUTE;
const SCHEDULE_INTERVAL = 60 * MINUTE;
const WEATHER_INTERVAL = 30 * MINUTE;
/** Virheen jälkeen lähdettä ei yritetä heti uudelleen. */
const RETRY_INTERVAL = 3 * MINUTE;
const USER_AGENT = "SveitsiRinteetApp/1.0 (+https://github.com/PilcQ/sveitsi-rinteet-app)";
const TIME_ZONE = "Europe/Helsinki";
const DAYS = 9;

/** Hakujen välillä säilytettävä tila. */
export interface State {
  status?: SlopeStatus;
  statusAt?: number;
  weekly?: Weekly;
  exceptions?: Exceptions;
  scheduleAt?: number;
  weather?: Weather | null;
  weatherAt?: number;
  /** Seuraava sallittu yritys lähteittäin. */
  next: { status: number; schedule: number; weather: number };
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
}
/** status.json */
export interface ApiStatus {
  updated: string;
  lifts: Counter | null;
  slopes: Counter | null;
  days: Day[];
  weather: Weather | null;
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
  return { next: { status: 0, schedule: 0, weather: 0 } };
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
        return parsePosts(data as Post[]);
      }),
    ]);
    if (weekly.status === "fulfilled") state.weekly = weekly.value;
    if (posts.status === "fulfilled") {
      const today = localDate(now);
      state.exceptions = Object.fromEntries(Object.entries(posts.value).filter(([day]) => day >= today));
    }
    if (weekly.status === "rejected") throw weekly.reason;
    if (posts.status === "rejected") throw posts.reason;
    state.scheduleAt = t;
  });
  run("weather", WEATHER_INTERVAL, "sää", async () => {
    state.weather = parseForecast(await (await get(fetcher, forecastUrl(now))).text(), now);
    state.weatherAt = t;
  });
  await Promise.all(jobs);
  return jobs.length > 0;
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
  const fresh = state.weather && Math.abs(Date.parse(state.weather.time) - now.getTime()) < 3 * 60 * MINUTE;
  return {
    updated: new Date(state.statusAt).toISOString(),
    lifts: state.status.lifts,
    slopes: state.status.slopes,
    days,
    weather: fresh ? state.weather! : null,
  };
}
