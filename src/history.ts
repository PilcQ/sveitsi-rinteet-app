/** Hissi- ja rinnemäärien muutos edelliseen aukiolopäivään. */
import type { Counter, SlopeStatus } from "./parser";

const KEYS = ["lifts", "slopes"] as const;
type Key = (typeof KEYS)[number];
/** Päivä → viimeksi aukioloaikana nähdyt määrät. */
export type Counts = Record<string, Partial<Record<Key, number>>>;
/** Tätä vanhempaan päivään ei verrata: tauko on silloin ollut pitkä tai kausi on vaihtunut. */
const MAX_DAYS = 14;

/** Laskuri, jossa on muutos edelliseen aukiolopäivään. Kentät puuttuvat, jos vertailtavaa ei ole. */
export type CounterChange = Counter & { change?: number; since?: string };

/** Lisää päivän määrät. Kaksi viimeisintä päivää riittää: tämä ja edellinen aukiolopäivä. */
export function record(counts: Counts, day: string, status: SlopeStatus): Counts {
  const seen = { ...counts[day] };
  for (const key of KEYS) if (status[key]) seen[key] = status[key].open;
  const merged: Counts = { ...counts, [day]: seen };
  return Object.fromEntries(Object.keys(merged).sort().slice(-2).map((d) => [d, merged[d]!]));
}

export function withChange(counts: Counts, key: Key, counter: Counter | null, day: string): CounterChange | null {
  if (!counter) return null;
  const since = Object.keys(counts).filter((d) => d < day && counts[d]![key] !== undefined).sort().at(-1);
  if (!since || Date.parse(day) - Date.parse(since) > MAX_DAYS * 86_400_000) return counter;
  return { ...counter, change: counter.open - counts[since]![key]!, since };
}
