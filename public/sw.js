// Verkko ensin, muisti varalla: sovellus aukeaa ilman yhteyttäkin, mutta päivitykset näkyvät heti.
const CACHE = "sveitsi-v25";
const SHELL = ["./", "style.css", "app.js", "state.js", "bus.js", "share.js", "users.js", "push.js", "icons.js", "sveitsi-rinteet-card.js", "manifest.webmanifest", "icon-192.png", "made-by-pilcq.svg", "made-by-pilcq-dark.svg", "buy-me-a-coffee.png", "kulppa-labs.svg"];
const TIMEOUT = 8000;
/** Sivun runko on jo muistissa, joten huonolla yhteydellä sitä ei odoteta kauan. */
const PAGE_TIMEOUT = 3000;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE)
      // Tilanne talteen heti ensimmäisellä avauksella; sen puuttuminen ei estä asennusta.
      .then((c) => Promise.all([c.addAll(SHELL.map((url) => new Request(url, { cache: "reload" }))), c.add("status.json").catch(() => {})]))
      .then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("sveitsi-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(url.searchParams.has("v") ? cacheFirst(e) : networkFirst(e.request));
});

// Ilmoitus rinteiden ja hissien muutoksista. Viestissä ei ole sisältöä, joten muutos ja päivän aukiolo haetaan tässä.
// iPhone vaatii, että jokaisesta viestistä näytetään ilmoitus heti: siksi haku on lyhyt, ja virheessä teksti on yleinen.
self.addEventListener("push", (e) => e.waitUntil(notify()));

// Samat kuin tiedostossa users.js: service worker ei voi ladata moduulia. Testi vahtii, että ne pysyvät samoina.
const USERS_API = "https://ucdpjogkfwougtswreta.supabase.co";
const KEY = "sb_publishable_7FPXqZJxDNnqaKngopoVIw_7smmd7Ie";
/** Vanhempaa muutosta ei näytetä uutena. Sama kuin ilmoituksen voimassaolo palvelussa. */
const EVENT_AGE = 6 * 3600 * 1000;

/** Rinteet ovat tärkeimmät: ne ovat otsikossa, kun ne muuttuivat. Hissit ovat silloin tekstissä. */
function pushText(event, status, now, fi) {
  const fresh = event && now - Date.parse(event.at) < EVENT_AGE ? event : {};
  const names = fi ? { slopes: "Rinteitä auki", lifts: "Hissejä auki" } : { slopes: "Slopes open", lifts: "Lifts open" };
  const line = (key) => {
    const c = fresh[key] || status?.[key];
    if (!c) return null;
    const diff = c.from === undefined ? 0 : c.open - c.from;
    return `${names[key]} ${c.open}/${c.total}${diff ? ` (${diff > 0 ? "+" : "−"}${Math.abs(diff)})` : ""}`;
  };
  const [first, second] = fresh.lifts && !fresh.slopes ? ["lifts", "slopes"] : ["slopes", "lifts"];
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Helsinki", dateStyle: "short" }).format(now);
  const today = status?.days.find((d) => d.date === date);
  const hours = today?.open ? `${fi ? "Tänään" : "Today"} ${today.hours}` : today?.open === false ? (fi ? "Tänään suljettu" : "Closed today") : null;
  const body = [line(second), hours].filter(Boolean).map((text) => `${text}.`).join(" ");
  return { title: line(first) || (fi ? "Rinnetilanne muuttui" : "Slope status changed"), body: body || (fi ? "Katso, mitä on auki." : "See what is open.") };
}

async function notify() {
  const get = async (url, options) => {
    const resp = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5000), ...options });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return resp.json();
  };
  const [event, status] = await Promise.all([
    get(`${USERS_API}/rest/v1/rpc/latest_push`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: "{}" }),
    get(`status.json?push=${Date.now()}`),
  ].map((p) => p.catch((err) => void console.warn(err))));
  const fi = !/^en\b/i.test(navigator.language || "fi");
  const { title, body } = pushText(event, status, Date.now(), fi);
  await self.registration.showNotification(title, { body, icon: "icon-192.png", tag: "sveitsi-rinteet", lang: fi ? "fi" : "en" });
}

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((all) => {
    const open = all.find((c) => c.url.startsWith(self.registration.scope));
    return open ? open.focus() : self.clients.openWindow("./");
  }));
});

// Versioidun osoitteen (?v=…) sisältö ei muutu, joten verkkoa ei odoteta. Tiedosto tarkistetaan silti taustalla.
async function cacheFirst(e) {
  const network = networkFirst(e.request);
  e.waitUntil(network.catch(() => {}));
  return (await (await caches.open(CACHE)).match(e.request)) || network;
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    // Selaimen oma välimuisti ohitetaan, jotta uusi sivu ei saa rinnalleen vanhaa tyyliä tai koodia.
    const resp = await fetch(request, { cache: "no-cache", signal: AbortSignal.timeout(request.mode === "navigate" ? PAGE_TIMEOUT : TIMEOUT) });
    if (resp.ok) await cache.put(request, resp.clone());
    if (resp.status < 500) return resp;
    return (await fromCache(cache, request)) || resp;
  } catch (err) {
    const cached = await fromCache(cache, request);
    if (cached) return cached;
    throw err;
  }
}

async function fromCache(cache, request) {
  const cached = await cache.match(request, { ignoreSearch: request.mode === "navigate" });
  if (!cached) return undefined;
  const headers = new Headers(cached.headers);
  headers.set("X-From-Cache", "1");
  return new Response(cached.body, { status: cached.status, headers });
}
