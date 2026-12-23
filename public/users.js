// Suuntaa-antava käyttäjämäärä: puhelin luo satunnaisen tunnisteen ja kertoo Supabaselle
// enintään kerran päivässä olevansa käytössä. Palvelu palauttaa, montako eri laitetta on
// näkynyt 7 päivän aikana. Nimeä, evästettä tai IP-osoitetta ei tallenneta.
import { localDate } from "./state.js";

export const USERS_API = "https://ucdpjogkfwougtswreta.supabase.co";
// Julkinen avain: sillä voi vain kirjata käynnin, lukea lukumäärän ja tilata tai perua ilmoitukset.
export const KEY = "sb_publishable_7FPXqZJxDNnqaKngopoVIw_7smmd7Ie";
const DEVICE = "sveitsi-device";
const COUNT = "sveitsi-users";

/**
 * Palauttaa viikon käyttäjämäärän tai null. Kysyy palvelulta vain, jos tältä päivältä ei ole
 * vielä lukua. Ilman tallennustilaa (yksityinen selaus) ei kirjata mitään, koska joka avaus
 * näyttäisi uudelta laitteelta.
 */
export async function weeklyUsers(storage, fetchFn = fetch, now = new Date()) {
  const today = localDate(now);
  let device;
  let saved;
  try {
    device = storage.getItem(DEVICE);
    if (!device) {
      device = crypto.randomUUID();
      storage.setItem(DEVICE, device);
    }
    saved = JSON.parse(storage.getItem(COUNT) || "null");
  } catch {
    return null;
  }
  if (saved?.day === today && Number.isInteger(saved.n)) return saved.n;
  try {
    const resp = await fetchFn(`${USERS_API}/rest/v1/rpc/record_visit`, {
      method: "POST",
      headers: { apikey: KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ device }),
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const n = await resp.json();
    if (!Number.isInteger(n)) throw new Error("bad count");
    try { storage.setItem(COUNT, JSON.stringify({ day: today, n })); } catch { /* täynnä */ }
    return n;
  } catch (err) {
    console.warn(err);
    return Number.isInteger(saved?.n) ? saved.n : null; // eilinen luku on parempi kuin ei mitään
  }
}
