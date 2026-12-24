// Verkko ensin, muisti varalla: sovellus aukeaa ilman yhteyttäkin, mutta päivitykset näkyvät heti.
const CACHE = "sveitsi-v22";
const SHELL = ["./", "style.css", "app.js", "state.js", "bus.js", "share.js", "users.js", "push.js", "icons.js", "sveitsi-rinteet-card.js", "manifest.webmanifest", "icon-192.png", "made-by-pilcq.svg", "made-by-pilcq-dark.svg", "buy-me-a-coffee.png", "kulppa-labs.svg"];
const TIMEOUT = 8000;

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
  e.respondWith(networkFirst(e.request));
});

// Ilmoitus uudesta rinteestä. Viestissä ei ole sisältöä, joten tilanne haetaan tässä. iPhone vaatii, että
// jokaisesta viestistä näytetään ilmoitus heti: siksi haku on lyhyt, ja virheessä teksti on yleinen.
self.addEventListener("push", (e) => e.waitUntil(notify()));

async function notify() {
  const fi = !/^en\b/i.test(navigator.language || "fi");
  let body = fi ? "Katso, mitä on auki." : "See what is open.";
  try {
    const resp = await fetch(`status.json?push=${Date.now()}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const { lifts: l, slopes: s, days } = await resp.json();
    const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Helsinki", dateStyle: "short" }).format(new Date());
    const today = days.find((d) => d.date === date);
    const parts = [];
    if (l && s) parts.push(fi ? `Avoinna ${l.open}/${l.total} hissiä ja ${s.open}/${s.total} rinnettä.` : `${l.open}/${l.total} lifts and ${s.open}/${s.total} slopes open.`);
    if (today?.open) parts.push(fi ? `Tänään ${today.hours}.` : `Today ${today.hours}.`);
    if (today?.open === false) parts.push(fi ? "Tänään suljettu." : "Closed today.");
    if (parts.length) body = parts.join(" ");
  } catch (err) {
    console.warn(err);
  }
  await self.registration.showNotification(fi ? "Sveitsissä avattiin lisää rinteitä tai hissejä" : "More slopes or lifts open at Sveitsi", {
    body, icon: "icon-192.png", tag: "sveitsi-rinteet", lang: fi ? "fi" : "en",
  });
}

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((all) => {
    const open = all.find((c) => c.url.startsWith(self.registration.scope));
    return open ? open.focus() : self.clients.openWindow("./");
  }));
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    // Selaimen oma välimuisti ohitetaan, jotta uusi sivu ei saa rinnalleen vanhaa tyyliä tai koodia.
    const resp = await fetch(request, { cache: "no-cache", signal: AbortSignal.timeout(TIMEOUT) });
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
