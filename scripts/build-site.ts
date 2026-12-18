/**
 * Kokoaa julkaistavan sivun kansioon dist/: sovellus, status.json ja state.json.
 * Edellinen tila luetaan julkaistulta sivulta (SITE_URL), jotta häiriössä näkyy viimeisin tieto
 * ja harvoin muuttuvia lähteitä haetaan harvemmin.
 */
import { cp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { emptyState, refresh, toApi, type State } from "../src/status";
import { versionAssets } from "../src/version";

const OUT = "dist";
// Ajastus heittelee muutaman minuutin: hieman etuajassa tullut ajo saa hakea silti.
const SLACK = 3 * 60_000;

async function previousState(): Promise<State> {
  const site = process.env.SITE_URL;
  if (!site) return emptyState();
  try {
    const resp = await fetch(new URL("state.json", site), { cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (resp.status === 404) return emptyState(); // ensimmäinen julkaisu
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const state = (await resp.json()) as State;
    return { ...state, next: { ...emptyState().next, ...state.next } };
  } catch (err) {
    console.warn(`::warning::Edellistä tilaa ei saatu: ${err}`);
    return emptyState();
  }
}

const now = new Date();
const state = await previousState();
state.next = { status: 0, schedule: state.news === undefined ? 0 : state.next.schedule - SLACK, weather: state.forecast ? state.next.weather - SLACK : 0, snow: state.next.snow - SLACK };
await refresh(state, now, fetch);
const status = toApi(state, now);

await rm(OUT, { recursive: true, force: true });
await cp("public", OUT, { recursive: true });
await rm(`${OUT}/_headers`, { force: true }); // vain Cloudflarelle
const names = (await readdir(OUT)).filter((f) => /\.(html|js|css)$/.test(f));
const files = Object.fromEntries(await Promise.all(names.map(async (f) => [f, await readFile(`${OUT}/${f}`, "utf8")] as const)));
for (const [f, text] of Object.entries(versionAssets(files))) await writeFile(`${OUT}/${f}`, text);
if (status) {
  await writeFile(`${OUT}/state.json`, JSON.stringify(state));
  await writeFile(`${OUT}/status.json`, JSON.stringify(status));
} else {
  console.warn("::warning::Rinnetilannetta ei saatu, eikä aiempaa ole.");
}
if (status && state.statusAt !== now.getTime()) console.warn("::warning::Rinteet-sivua ei saatu: julkaistaan edellinen tieto.");
console.log(
  JSON.stringify({ lifts: status?.lifts, slopes: status?.slopes, weather: status?.weather, forecast: status?.forecast.length, snow: status?.snow, news: status?.news, updated: status?.updated, days: status?.days.map((d) => `${d.date} ${d.hours}${d.note ? ` (${d.note})` : ""}`) }, null, 2),
);
