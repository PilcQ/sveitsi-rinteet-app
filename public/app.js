import { ICONS } from "./icons.js";
import { toStates } from "./state.js";
import { BUS, busesLeft } from "./bus.js";
import { shareText } from "./share.js";
import { weeklyUsers } from "./users.js";
import { disablePush, enablePush, pushOn, pushSupported } from "./push.js";

// Home Assistantin peruselementit, joita kortti käyttää.
customElements.define(
  "ha-icon",
  class extends HTMLElement {
    connectedCallback() {
      const path = ICONS[this.getAttribute("icon")];
      if (path) {
        this.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" style="width:var(--mdc-icon-size,24px);height:var(--mdc-icon-size,24px);fill:currentColor"><path d="${path}"></path></svg>`;
      }
    }
  },
);
customElements.define(
  "ha-card",
  class extends HTMLElement {
    connectedCallback() {
      Object.assign(this.style, {
        display: "block", background: "var(--card-background-color)", color: "var(--primary-text-color)",
        borderRadius: "16px", boxShadow: "var(--card-shadow)",
      });
    }
  },
);
await import("./sveitsi-rinteet-card.js");

const REFRESH = 5 * 60 * 1000;
const fi = !/^en\b/i.test(navigator.language || "fi");
const T = fi
  ? {
      loading: "Haetaan tilannetta…",
      failed: "Tietoja ei saatu juuri nyt.",
      offline: "Ei yhteyttä. Näytetään viimeksi haettu tilanne.",
      retry: "Yritä uudelleen",
      install: "Lisää puhelimen aloitusnäytölle",
      installButton: "Asenna",
      ios: "Avaa Jaa-valikko ja valitse Lisää Koti-valikkoon.",
      close: "Sulje",
      news: "Ajankohtaista",
      bus: `Bussit · Linja ${BUS.line}`,
      busDays: "Ma–pe",
      busSlopes: "Rautatieasema → hiihtokeskus",
      busSlopesNote: "Kerro kuljettajalle, että jäät hiihtokeskukselle.",
      busStation: "Hiihtokeskus → rautatieasema",
      busStationNote: "Pysäkki: Golftien P-paikka. Ole paikalla muutamaa minuuttia aiemmin.",
      busArrives: "perillä ~{t}",
      busAtStop: "pysäkillä ~{t}",
      busLink: "Aikataulut: Hyvinkään Liikenne",
      share: "Lähdetäänkö laskemaan?",
      shareNote: "Jaa rinnetilanne kaverille",
      push: "Ilmoita uusista rinteistä",
      pushOff: "Viesti, kun uusi rinne tai hissi avataan",
      pushOn: "Päällä. Viesti tulee klo 7–22.",
      pushDenied: "Salli ilmoitukset ensin puhelimen asetuksista.",
      pushFailed: "Ei onnistunut. Yritä hetken päästä uudelleen.",
      copied: "Viesti kopioitu. Liitä se keskusteluun.",
      users: ["≈ 1 käyttäjä viimeisen 7 päivän aikana", "≈ {n} käyttäjää viimeisen 7 päivän aikana"],
      about: "Epävirallinen sovellus. Sää: Ilmatieteen laitos, avoin data (CC BY 4.0).",
    }
  : {
      loading: "Loading…",
      failed: "Could not get the status right now.",
      offline: "No connection. Showing the last known status.",
      retry: "Try again",
      install: "Add to your home screen",
      installButton: "Install",
      ios: "Open the Share menu and choose Add to Home Screen.",
      close: "Close",
      news: "News in Finnish",
      bus: `Buses · Line ${BUS.line}`,
      busDays: "Mon–Fri",
      busSlopes: "Railway station → ski centre",
      busSlopesNote: "Tell the driver you are going to the ski centre.",
      busStation: "Ski centre → railway station",
      busStationNote: "Stop: Golftie car park. Be there a few minutes early.",
      busArrives: "arrives ~{t}",
      busAtStop: "at stop ~{t}",
      busLink: "Timetables: Hyvinkään Liikenne",
      share: "Shall we go skiing?",
      shareNote: "Share the slope status with a friend",
      push: "Notify me of new slopes",
      pushOff: "A message when a new slope or lift opens",
      pushOn: "On. Messages arrive between 7 and 22.",
      pushDenied: "Allow notifications in your phone settings first.",
      pushFailed: "That did not work. Try again in a moment.",
      copied: "Message copied. Paste it into a chat.",
      users: ["≈ 1 user in the last 7 days", "≈ {n} users in the last 7 days"],
      about: "Unofficial app. Weather: Finnish Meteorological Institute, open data (CC BY 4.0).",
    };

const $ = (id) => document.getElementById(id);
document.documentElement.lang = fi ? "fi" : "en";
$("about").textContent = T.about;
$("message-text").textContent = T.loading;
$("retry").textContent = T.retry;

// Kortti on sama tiedosto kuin Home Assistantissa. Napautettavan näköinen osoitin poistetaan,
// koska täällä ei avaudu lisätietoja.
const CARD_STYLE = new CSSStyleSheet();
CARD_STYLE.replaceSync("[data-entity] { cursor: default !important; }");

$("bus-title").textContent = T.bus;
$("bus-days").textContent = T.busDays;
$("bus-link").textContent = T.busLink;
$("bus-link").href = BUS.url;

$("share-title").textContent = T.share;
$("share-note").textContent = T.shareNote;
async function share() {
  const text = shareText(data, new Date(), fi);
  const url = new URL("./", location.href).href;
  try {
    if (navigator.share) return await navigator.share({ text, url });
    await navigator.clipboard.writeText(`${text}\n${url}`); // selain ilman jakovalikkoa
    $("share-note").textContent = T.copied;
    setTimeout(() => ($("share-note").textContent = T.shareNote), 4000);
  } catch (err) {
    if (err.name !== "AbortError") console.warn(err); // käyttäjä sulki jakovalikon
  }
}
// Jakaminen ja aloitusnäytölle lisääminen näkyvät vain kosketusnäytöllä: puhelimessa ja tabletissa, ei tietokoneen selaimessa.
const touch = matchMedia("(pointer: coarse)").matches;
$("share").hidden = !touch;
$("share").addEventListener("click", share);

function drawBus() {
  const buses = busesLeft(new Date(), data?.days);
  $("bus").hidden = !buses;
  for (const [id, times, title, note, estimate] of [
    ["bus-slopes", buses?.toSlopes, T.busSlopes, T.busSlopesNote, T.busArrives],
    ["bus-station", buses?.toStation, T.busStation, T.busStationNote, T.busAtStop],
  ]) {
    const box = $(id);
    box.hidden = !times?.length;
    if (box.hidden) continue;
    box.querySelector("h3").textContent = title;
    box.querySelector("p").textContent = note;
    box.querySelector("ul").replaceChildren(...times.map((t) => {
      const li = document.createElement("li");
      const clock = (s) => (fi ? s.replace(":", ".") : s);
      li.textContent = clock(t.time);
      const stop = document.createElement("small");
      stop.textContent = estimate.replace("{t}", clock(t.stop));
      li.append(stop);
      return li;
    }));
  }
}

function drawNews() {
  const news = data.news;
  $("news").hidden = !news;
  if (!news) return;
  const [, m, d] = news.date.split("-").map(Number);
  $("news").href = news.link;
  $("news-label").textContent = `${T.news} · ${d}.${m}.`;
  $("news-title").textContent = news.title;
}

let card;
let data;
let loadedAt = 0;

function draw() {
  drawBus();
  if (!data) return;
  drawNews();
  if (!card) {
    card = document.createElement("sveitsi-rinteet-card");
    card.setConfig({});
    $("card").replaceChildren(card);
  }
  card.hass = {
    language: fi ? "fi" : "en",
    config: { time_zone: "Europe/Helsinki" },
    states: toStates(data),
    entities: {},
  };
  card.shadowRoot.adoptedStyleSheets = [CARD_STYLE];
}

function message(text, retry) {
  $("message").hidden = !text;
  $("message-text").textContent = text;
  $("retry").hidden = !retry;
}

// Pidempi kuin sw.js:n raja, jotta puhelimen muistissa oleva tilanne ehtii tulla ensin.
const TIMEOUT = 15_000;

async function load() {
  try {
    const resp = await fetch("status.json", { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    data = await resp.json();
    loadedAt = Date.now();
    draw();
    // Service worker merkitsee vastauksen, joka tuli puhelimen muistista.
    message(resp.headers.has("X-From-Cache") ? T.offline : "", resp.headers.has("X-From-Cache"));
  } catch (err) {
    console.warn(err);
    draw();
    message(data ? T.offline : T.failed, true);
  }
}

$("retry").addEventListener("click", load);
addEventListener("online", load);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  draw();
  if (Date.now() - loadedAt > 60_000) load();
});
setInterval(() => {
  if (document.hidden) return;
  draw(); // jäljellä oleva aika juoksee
  if (Date.now() - loadedAt > REFRESH) load();
}, 30_000);

// --- Asennus aloitusnäytölle ---------------------------------------------

const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* yksityinen selaus */ } },
};
const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
function offerInstall(text, prompt) {
  if (!touch || installed || store.get("sveitsi-install-closed")) return;
  $("install-title").textContent = T.install;
  $("install-text").textContent = text;
  $("install-close").setAttribute("aria-label", T.close);
  $("install-button").textContent = T.installButton;
  $("install-button").hidden = !prompt;
  $("install-button").onclick = async () => {
    $("install").hidden = true;
    await prompt.prompt();
  };
  $("install").hidden = false;
}
$("install-close").addEventListener("click", () => {
  $("install").hidden = true;
  store.set("sveitsi-install-closed", "1");
});
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  offerInstall("", e);
});
addEventListener("appinstalled", () => ($("install").hidden = true));
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
if (ios) offerInstall(T.ios, null);

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(console.warn);

// --- Ilmoitukset ----------------------------------------------------------

function drawPush(on, note = on ? T.pushOn : T.pushOff) {
  $("push").setAttribute("aria-checked", String(on));
  $("push-note").textContent = note;
}
if (touch && pushSupported()) {
  $("push-title").textContent = T.push;
  drawPush(false);
  $("push").hidden = false;
  pushOn(store).then((on) => on && drawPush(true)).catch((err) => {
    console.warn(err); // tilaus on yhä puhelimessa, vain sen tarkistus epäonnistui
    drawPush(true);
  });
  $("push").addEventListener("click", async () => {
    if ($("push").getAttribute("aria-busy") === "true") return;
    const wasOn = $("push").getAttribute("aria-checked") === "true";
    $("push").setAttribute("aria-busy", "true");
    try {
      if (wasOn) {
        await disablePush(store).catch(console.warn); // tilaus loppuu puhelimessa, vaikka palvelu ei vastaisi
        drawPush(false);
      } else {
        const on = await enablePush(store);
        drawPush(on, on ? T.pushOn : T.pushDenied);
      }
    } catch (err) {
      console.warn(err);
      drawPush(wasOn, T.pushFailed);
    } finally {
      $("push").removeAttribute("aria-busy");
    }
  });
}
drawBus();
load();
// Käyttäjämäärä ei saa hidastaa eikä rikkoa sivua: se näkyy vasta, kun luku on saatu.
weeklyUsers(localStorage).then((n) => {
  if (!n) return;
  // Liukuva 7 päivän jakso, ei kalenteriviikko: luku ei nollaudu maanantaisin.
  $("users").textContent = T.users[n === 1 ? 0 : 1].replace("{n}", n.toLocaleString(fi ? "fi-FI" : "en"));
  $("users").hidden = false;
}).catch(console.warn);
