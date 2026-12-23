// Hyvinkään paikallisliikenteen linja 8: hiihtokeskuksen (Golftien pysäkin) kautta ajavat vuorot.
// Lähde: Hyvinkään Liikenteen talviaikataulut 12.8.2026 alkaen, s. 22. Päivitä ajat ja voimassaolo,
// kun aikataulu vaihtuu: https://www.hyvinkaanliikenne.fi/aikataulut/
export const BUS = {
  line: "8",
  url: "https://www.hyvinkaanliikenne.fi/aikataulut/",
  from: "2026-08-12",
  to: "2027-05-31", // kesällä linja 8 on ollut kutsuliikennettä
  // Lähtö rautatieasemalta ja arvioitu aika hiihtokeskuksella (tarvittaessa-pysäkki, ei virallista aikaa).
  // Arvio: ajoaika 10 min, sama kuin vastasuunnassa linjan pysäkkiaikataulussa (hiihtokeskus 17:25, asema 17:35).
  toSlopes: [
    { time: "13:45", stop: "13:55" },
    { time: "14:45", stop: "14:55" },
    { time: "15:45", stop: "15:55" },
    { time: "16:45", stop: "16:55" },
  ],
  // Virallinen lähtöaika Sahanmäestä (viimeinen Kaupungin varikolta) ja arvioitu aika Golftien P-paikalla.
  // Pysäkkiajat: Hyvinkään Liikenteen sähköposti 18.12.2026.
  toStation: [
    { time: "17:10", stop: "17:20" },
    { time: "18:10", stop: "18:20" },
    { time: "20:02", stop: "20:08" },
  ],
};

const iso = (d) => d.toISOString().slice(0, 10);

/** Pääsiäispäivä (gregoriaaninen kalenteri). */
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return new Date(Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1));
}

/** Pyhät ja aatot, jolloin ajetaan lauantai- tai sunnuntaivuorot tai ei lainkaan: linja 8 ei silloin kulje. */
function isHoliday(date) {
  if (["01-01", "01-06", "05-01", "12-06", "12-24", "12-25", "12-26"].includes(date.slice(5))) return true;
  const day = easter(Number(date.slice(0, 4)));
  return [-2, 1, 39].some((n) => iso(new Date(day.getTime() + n * 86_400_000)) === date); // pitkäperjantai, 2. pääsiäispäivä, helatorstai
}

export function runsOn(date) {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return weekday >= 1 && weekday <= 5 && date >= BUS.from && date <= BUS.to && !isHoliday(date);
}

/**
 * Tämän päivän jäljellä olevat vuorot Suomen aikaa, tai null, kun niitä ei ole tai rinne on tänään kiinni.
 * days on status.json-tiedoston päivälista. Jos aukiolo ei ole tiedossa, vuorot näytetään.
 */
export function busesLeft(now, days = []) {
  const [date, time] = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Helsinki", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(now).split(" ");
  if (!runsOn(date) || days.find((d) => d.date === date)?.open === false) return null;
  const toSlopes = BUS.toSlopes.filter((b) => b.time >= time); // näkyy, kunnes bussi on lähtenyt asemalta
  const toStation = BUS.toStation.filter((b) => b.stop >= time); // näkyy, kunnes bussi on ollut pysäkillä
  return toSlopes.length || toStation.length ? { toSlopes, toStation } : null;
}
