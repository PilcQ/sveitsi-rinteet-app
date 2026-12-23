/** Ilmoitusten logiikka ilman tietokantaa ja verkkoa. */

export interface Counts {
  lifts: number | null;
  slopes: number | null;
}
interface Counter {
  open: number;
  change?: number;
}
export interface Status {
  updated: string;
  lifts: Counter | null;
  slopes: Counter | null;
}
const MAX_AGE = 60 * 60_000;
const KEYS = ["lifts", "slopes"] as const;

/** Ilmoituksia lähetetään klo 7–22 Suomen aikaa. */
function awake(now: Date): boolean {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Helsinki", hour: "2-digit", hourCycle: "h23" }).format(now));
  return hour >= 7 && hour < 22;
}

/**
 * Vertaa uutta tilannetta edelliseen. Palauttaa null, kun mitään ei pidä muuttaa: tieto on vanha tai on yö.
 * Yöllä edellinen tilanne jää voimaan, joten yön aikana lisätystä rinteestä kerrotaan aamulla.
 * notify on tosi, kun määrä kasvoi eikä kyse ole saman rinteen avaamisesta uudelleen (change).
 */
export function compare(prev: Counts, status: Status, now: Date): { counts: Counts; notify: boolean } | null {
  if (Math.abs(now.getTime() - Date.parse(status.updated)) > MAX_AGE || !awake(now)) return null;
  const counts = { ...prev };
  let notify = false;
  for (const key of KEYS) {
    const current = status[key];
    if (!current) continue;
    const old = prev[key];
    if (old !== null && current.open > old && (current.change === undefined || current.change > 0)) notify = true;
    counts[key] = current.open;
  }
  return { counts, notify };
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
