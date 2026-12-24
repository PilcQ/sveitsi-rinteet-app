/** Ilmoitusten logiikka ilman tietokantaa ja verkkoa. */

export interface Counts {
  lifts: number | null;
  slopes: number | null;
}
interface Counter {
  open: number;
  total: number;
}
export interface Status {
  updated: string;
  lifts: Counter | null;
  slopes: Counter | null;
  days: { opens: string | null; closes: string | null }[];
}
/** Muutos, josta puhelin tekee ilmoituksen tekstin (public/sw.js). */
export type Changes = Partial<Record<"lifts" | "slopes", Counter & { from: number }>>;

const MAX_AGE = 60 * 60_000;
/** Hiihtokeskus voi päivittää laskurin vasta avaamisen jälkeen: väheneminen kerrotaan aikaisintaan puolen tunnin päästä. */
const OPENING_DELAY = 30 * 60_000;
const KEYS = ["lifts", "slopes"] as const;

/** Ilmoituksia lähetetään klo 7–22 Suomen aikaa. */
function awake(now: Date): boolean {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Helsinki", hour: "2-digit", hourCycle: "h23" }).format(now));
  return hour >= 7 && hour < 22;
}

/**
 * Vertaa uutta tilannetta viimeksi ilmoitettuun. Palauttaa null, kun tieto on vanha tai on yö: silloin
 * edellinen tilanne jää voimaan, ja yön aikana lisätystä rinteestä kerrotaan aamulla.
 * Avautumisesta kerrotaan heti. Vähenemisestä kerrotaan vain aukioloaikana, jotta illalla tai suljettuna
 * päivänä nollattu laskuri ei näytä rinteiden sulkemiselta eikä seuraava aamu uusilta rinteiltä.
 */
export function compare(prev: Counts, status: Status, now: Date): { counts: Counts; changes: Changes | null } | null {
  if (Math.abs(now.getTime() - Date.parse(status.updated)) > MAX_AGE || !awake(now)) return null;
  const open = status.days.some((d) => d.opens && d.closes && now.getTime() >= Date.parse(d.opens) + OPENING_DELAY && now < new Date(d.closes));
  const counts = { ...prev };
  const changes: Changes = {};
  for (const key of KEYS) {
    const current = status[key];
    if (!current) continue;
    const from = prev[key];
    if (from !== null && current.open < from && !open) continue;
    if (from !== null && current.open !== from) changes[key] = { from, open: current.open, total: current.total };
    counts[key] = current.open;
  }
  return { counts, changes: Object.keys(changes).length ? changes : null };
}

export const base64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

/** VAPID-otsake (RFC 8292). Ilmoituksessa ei ole sisältöä, joten salausta ei tarvita. */
export async function vapidHeader(endpoint: string, key: CryptoKey, publicKey: string, subject: string, now: Date): Promise<string> {
  const part = (value: unknown) => base64url(new TextEncoder().encode(JSON.stringify(value)));
  const exp = Math.floor(now.getTime() / 1000) + 12 * 3600;
  const body = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp, sub: subject })}`;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(body));
  return `vapid t=${body}.${base64url(new Uint8Array(signature))}, k=${publicKey}`;
}
