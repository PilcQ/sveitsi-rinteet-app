// Ilmoitukset rinteiden ja hissien muutoksista. Palveluun tallennetaan vain selaimen antama ilmoitusosoite.
// Lähetys: supabase/functions/push. Ilmoituksen teksti tehdään puhelimessa (sw.js).
import { USERS_API, KEY } from "./users.js";

/** Palvelun julkinen avain. Yksityinen avain on vain tietokannassa. */
const PUBLIC_KEY = "BDC9SVcQZtAkUrQ2y1gSAHLffsWVM_-CuFHKa2e_awB1PwoDu8HQPJj7P_E784Rg8vOgUhGMsT6REET7g1_cU_A";
const WANTED = "sveitsi-push";

/** iPhonessa ilmoitukset toimivat vain aloitusnäytölle lisätyssä sovelluksessa: muualla PushManager puuttuu. */
export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function call(name, endpoint) {
  const resp = await fetch(`${USERS_API}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint }),
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
}

async function subscribe() {
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: Uint8Array.from(atob(PUBLIC_KEY.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0)),
  });
  await call("save_push", sub.endpoint);
}

/** Ovatko ilmoitukset päällä. Uusii tilauksen, jos selain on poistanut tai vaihtanut sen. */
export async function pushOn(storage) {
  if (Notification.permission !== "granted" || storage.get(WANTED) !== "1") return false;
  await subscribe();
  return true;
}

/** Kysyy luvan ja tilaa. Palauttaa false, jos lupaa ei annettu. Kutsutaan suoraan painalluksesta. */
export async function enablePush(storage) {
  if ((await Notification.requestPermission()) !== "granted") return false;
  await subscribe();
  storage.set(WANTED, "1");
  return true;
}

export async function disablePush(storage) {
  storage.set(WANTED, "0");
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;
  await sub.unsubscribe(); // ilmoitukset loppuvat tähän, vaikka seuraava kutsu epäonnistuisi
  await call("delete_push", sub.endpoint);
}
