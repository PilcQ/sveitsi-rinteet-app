// Kaverille jaettava viesti sen hetken tilanteesta.
import { MAX_AGE, localDate } from "./state.js";

const TEXT = {
  fi: {
    ask: "Lähdetäänkö laskemaan?",
    now: "Hyvinkään Sveitsissä nyt auki {c}, tänään {h}.",
    nowPlain: "Hyvinkään Sveitsi on nyt auki, tänään {h}.",
    later: "Hyvinkään Sveitsi on auki {d} {h}",
    today: "tänään", tomorrow: "huomenna",
    lifts: "{n} hissiä", slopes: "{n} rinnettä", and: " ja ",
    weekdays: ["su", "ma", "ti", "ke", "to", "pe", "la"],
  },
  en: {
    ask: "Shall we go skiing?",
    now: "Sveitsi ski centre in Hyvinkää is open now: {c}, today {h}.",
    nowPlain: "Sveitsi ski centre in Hyvinkää is open now, today {h}.",
    later: "Sveitsi ski centre in Hyvinkää is open {d} {h}",
    today: "today", tomorrow: "tomorrow",
    lifts: "{n} lifts", slopes: "{n} slopes", and: " and ",
    weekdays: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  },
};

export function shareText(data, now = new Date(), fi = true) {
  const t = fi ? TEXT.fi : TEXT.en;
  // Seuraava aukiolo: päivä, joka ei ole vielä päättynyt.
  const day = data?.days.find((d) => d.open && d.hours && now < new Date(d.closes));
  if (!day) return t.ask;

  const today = localDate(now);
  const fresh = now - Date.parse(data.updated) < MAX_AGE;
  const counts = [["lifts", data.lifts], ["slopes", data.slopes]]
    .filter(([, c]) => fresh && c?.open > 0)
    .map(([key, c]) => t[key].replace("{n}", `${c.open}/${c.total}`))
    .join(t.and);
  const fill = (s, d = "") => `${t.ask} ${s.replace("{c}", counts).replace("{d}", d).replace("{h}", day.hours)}`;

  if (now >= new Date(day.opens)) return fill(counts ? t.now : t.nowPlain);
  if (day.date === today) return `${fill(t.later, t.today)}${counts ? `: ${counts}` : ""}.`;
  const noon = new Date(`${day.date}T12:00:00Z`);
  const tomorrow = noon - new Date(`${today}T12:00:00Z`) === 86_400_000;
  const name = tomorrow ? t.tomorrow : `${t.weekdays[noon.getUTCDay()]} ${noon.getUTCDate()}.${noon.getUTCMonth() + 1}.`;
  return `${fill(t.later, name)}.`; // tulevan päivän hissimääriä ei tiedetä
}
