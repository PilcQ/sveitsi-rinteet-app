// Muuttaa status.json-tiedoston samoiksi tiloiksi, joita kortti lukee Home Assistantissa.

/** Tätä vanhempia hissi- ja rinnemääriä ei näytetä enää nykytilanteena. */
export const MAX_AGE = 3 * 60 * 60 * 1000;
const MAX_SNOW_AGE = 6 * 60 * 60 * 1000;

export function localDate(now) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Helsinki", dateStyle: "short" }).format(now);
}

export function toStates(data, now = new Date()) {
  const fresh = now.getTime() - Date.parse(data.updated) < MAX_AGE;
  // Puhelimeen jäänyt tieto voi olla eiliseltä: päivät haetaan päivämäärän mukaan.
  const start = data.days.findIndex((d) => d.date === localDate(now));
  const days = start < 0 ? [] : data.days.slice(start);
  const today = days[0];
  const states = {};
  const put = (id, state, attributes = {}) => {
    states[id] = { entity_id: id, state, attributes, last_updated: data.updated };
  };
  const counter = (id, c) =>
    c && fresh ? put(id, String(c.open), { total: c.total, change: c.change ?? null, change_since: c.since ?? null }) : put(id, "unavailable");

  counter("sensor.sveitsi_hissit", data.lifts);
  counter("sensor.sveitsi_rinteet", data.slopes);

  const open =
    today && today.open !== null
      ? Boolean(today.open) && now >= new Date(today.opens) && now < new Date(today.closes)
      : null;
  put("binary_sensor.sveitsi_auki_nyt", open === null ? "unknown" : open ? "on" : "off");

  const hours = (id, day, extra = {}) =>
    day ? put(id, day.hours ?? "unknown", { ...day, ...extra }) : put(id, "unknown");
  hours("sensor.sveitsi_aukiolo_tanaan", today, { week: days.slice(0, 7) });
  hours("sensor.sveitsi_aukiolo_huomenna", days[1]);

  if (data.weather && Math.abs(now - Date.parse(data.weather.time)) < MAX_AGE) {
    const w = data.weather;
    put("sensor.sveitsi_lampotila", String(w.temperature), {
      condition: w.condition, description: w.description, uv_index: w.uvIndex ?? null, unit_of_measurement: "°C", forecast: data.forecast ?? [],
    });
  }
  if (data.snow && now - Date.parse(data.snow.time) <= MAX_SNOW_AGE) {
    put("sensor.sveitsi_luonnonlumi", String(data.snow.depth), { unit_of_measurement: "cm", station: data.snow.station });
  }
  return states;
}
