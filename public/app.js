import { ICONS } from "./icons.js";
import { toStates } from "./state.js";
import { BUS, busesLeft } from "./bus.js";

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
      bus: `Bussit · Linja ${BUS.line}`,
      busDays: "Ma–pe",
      busSlopes: "Rautatieasema → hiihtokeskus",
      busSlopesNote: "Kerro kuljettajalle, että jäät hiihtokeskukselle.",
      busStation: "Hiihtokeskus → rautatieasema",
      busStationNote: "Golftien pysäkki. Ajat ovat linjan lähtöaikoja: bussi on pysäkillä hieman myöhemmin.",
      busLink: "Aikataulut: Hyvinkään Liikenne",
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
      bus: `Buses · Line ${BUS.line}`,
      busDays: "Mon–Fri",
      busSlopes: "Railway station → ski centre",
      busSlopesNote: "Tell the driver you are going to the ski centre.",
      busStation: "Ski centre → railway station",
      busStationNote: "Golftie stop. Times are when the bus starts its route: it reaches the stop a little later.",
      busLink: "Timetables: Hyvinkään Liikenne",
      about: "Unofficial app. Weather: Finnish Meteorological Institute, open data (CC BY 4.0).",
    };

const $ = (id) => document.getElementById(id);
document.documentElement.lang = fi ? "fi" : "en";
$("about").textContent = T.about;
$("message-text").textContent = T.loading;
$("retry").textContent = T.retry;

// Kortti on sama tiedosto kuin Home Assistantissa. Puhelimen kapealle näytölle yläpalkki tiivistetään,
// ja napautettavan näköinen osoitin poistetaan, koska täällä ei avaudu lisätietoja.
const CARD_STYLE = new CSSStyleSheet();
CARD_STYLE.replaceSync(`
  [data-entity] { cursor: default !important; }
  .side { flex: 0 0 auto; }
  @media (max-width: 430px) {
    .header { gap: 6px; padding-left: 14px; padding-right: 12px; }
    .title { font-size: 1.2em; gap: 6px; }
    .weather { padding: 2px 6px; gap: 4px; }
    .weather ha-icon { --mdc-icon-size: 22px; }
    .weather .temp { font-size: 1.1em; }
    .badge { font-size: 0.8em; padding: 4px 9px; }
  }
  @media (max-width: 350px) {
    .title > ha-icon { display: none; }
    .day .hh { font-size: 0.64em; }
  }
`);

$("bus-title").textContent = T.bus;
$("bus-days").textContent = T.busDays;
$("bus-link").textContent = T.busLink;
$("bus-link").href = BUS.url;

function drawBus() {
  const buses = busesLeft(new Date());
  $("bus").hidden = !buses;
  for (const [id, times, title, note] of [
    ["bus-slopes", buses?.toSlopes, T.busSlopes, T.busSlopesNote],
    ["bus-station", buses?.toStation, T.busStation, T.busStationNote],
  ]) {
    const box = $(id);
    box.hidden = !times?.length;
    if (box.hidden) continue;
    box.querySelector("h3").textContent = title;
    box.querySelector("p").textContent = note;
    box.querySelector("ul").replaceChildren(...times.map((t) => {
      const li = document.createElement("li");
      li.textContent = fi ? t.replace(":", ".") : t;
      return li;
    }));
  }
}

let card;
let data;
let loadedAt = 0;

function draw() {
  drawBus();
  if (!data) return;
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

async function load() {
  try {
    const resp = await fetch("status.json", { cache: "no-store" });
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
  if (installed || store.get("sveitsi-install-closed")) return;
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
drawBus();
load();
