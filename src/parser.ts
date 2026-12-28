/**
 * Jäsentimet sveitsinhiihtokeskus.fi:n sivuille.
 * Samat säännöt kuin Home Assistant -integraatiossa (ha-sveitsi-rinteet, parser.py).
 * Päivät ovat merkkijonoja "2026-12-24", kellonajat minuutteja keskiyöstä.
 */

export const SLOPES_URL = "https://sveitsinhiihtokeskus.fi/rinteet/";
export const HOURS_URL = "https://sveitsinhiihtokeskus.fi/ota-yhteytta/";
export const POSTS_URL =
  "https://sveitsinhiihtokeskus.fi/wp-json/wp/v2/posts?per_page=20&_fields=id,date,link,title,content";

export interface Hours {
  /** null = suljettu */
  opens: number | null;
  closes: number | null;
  source: "sivu" | "viikko" | "poikkeus";
  note: string | null;
  link: string | null;
}
export interface Counter {
  open: number;
  total: number;
}
export interface SlopeStatus {
  lifts: Counter | null;
  slopes: Counter | null;
  today: Hours | null;
}
export interface Post {
  id?: number;
  date?: string;
  link?: string;
  title?: { rendered?: string };
  content?: { rendered?: string };
}
/** 0 = maanantai */
export type Weekly = Record<number, Hours>;
export type Exceptions = Record<string, Hours>;

const WEEKDAYS: Record<string, number> = { ma: 0, ti: 1, ke: 2, to: 3, pe: 4, la: 5, su: 6 };
const OPENING_POST = /aukiolo|suljettu|avoinna|\bauki\b/i;
const NOT_SLOPES = /vuokraamo|parkki|ravintola(?! auki)|myynti|kahvila/i;
const CLOSED = /suljettu|kiinni/i;
const HOURS =
  /(?<![\d.])(\d{1,2})(?:[.:](\d{2}))?\s*[-–—]\s*(\d{1,2})(?:[.:](\d{2}))?(?![\d.]*\d\.)/;
// 24.12. | 26.-27.12. | 31.12.-1.1. | 31.12.2025-1.1.2026 | 16.2.-22.2.2026
const DATES =
  /(?<![\d.])(\d{1,2})\.(?:(\d{1,2})\.(?:(\d{4})\b)?)?(?:\s*[-–]\s*(\d{1,2})\.(\d{1,2})\.(?:(\d{4})\b)?)?/;
const WEEKDAY_RANGE = /^\s*(ma|ti|ke|to|pe|la|su)(?:\s*[-–]\s*(ma|ti|ke|to|pe|la|su))?\b/i;
const DAY_NAMES = /^(maanantai|tiistai|keskiviikko|torstai|perjantai|lauantai|sunnuntai)/i;
const SKIP_WORDS = new Set(["rinteet", "klo", "auki", "avoinna", "jälleen", "taas"]);

export class ParseError extends Error {}

// --- Päivät ---------------------------------------------------------------

export function addDays(day: string, count: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
}
export function weekday(day: string): number {
  return (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
}
function makeDay(year: number, month: number, day: number): string | null {
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return d.toISOString().slice(0, 10);
}

// --- Teksti ---------------------------------------------------------------

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—",
  auml: "ä", ouml: "ö", aring: "å", Auml: "Ä", Ouml: "Ö", Aring: "Å", hellip: "…", rsquo: "’",
};
function decode(text: string): string {
  return text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => {
    if (name) return ENTITIES[name] ?? all;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}
function clean(text: string): string {
  return decode(text).replace(/\s+/g, " ").trim();
}
function stripTags(html: string): string {
  return html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]*>/g, " ");
}

export function parseCounter(text: string): Counter | null {
  const m = /(\d+)\s*\/\s*(\d+)/.exec(text);
  return m ? { open: Number(m[1]), total: Number(m[2]) } : null;
}

function clockMinutes(h: string, m: string | undefined): number | null {
  const hour = Number(h);
  const minute = Number(m ?? 0);
  return hour < 24 && minute < 60 ? hour * 60 + minute : null;
}

/** "16 - 20", "12-20.30", "Suljettu" → Hours, muuten null. */
export function parseHoursText(
  raw: string, source: Hours["source"], note: string | null = null, link: string | null = null,
): Hours | null {
  const text = clean(raw);
  const hours = HOURS.exec(text);
  const closed = CLOSED.exec(text);
  if (closed && (!hours || closed.index < hours.index)) {
    return { opens: null, closes: null, source, note, link };
  }
  if (!hours) return null;
  const opens = clockMinutes(hours[1]!, hours[2]);
  const closes = clockMinutes(String(Number(hours[3]) % 24), hours[4]);
  if (opens === null || closes === null) return null;
  return { opens, closes, source, note, link };
}

export function hoursText(h: Hours): string {
  if (h.opens === null || h.closes === null) return "Suljettu";
  const fmt = (v: number) => (v % 60 ? `${Math.floor(v / 60)}.${String(v % 60).padStart(2, "0")}` : `${v / 60}`);
  return `${fmt(h.opens)}–${fmt(h.closes)}`;
}

// --- Sivut ----------------------------------------------------------------

/** Rinteet-sivun laskurit ja yläkulman "TÄNÄÄN 16 - 20". */
export function parseSlopesPage(page: string): SlopeStatus {
  const status: SlopeStatus = { lifts: null, slopes: null, today: null };
  // Jokainen laskuri: <h3>AVOIMET HISSIT</h3> ja sen jälkeen <span>5/5</span> samassa sarakkeessa.
  for (const part of page.split(/status-card__content__column\b/).slice(1)) {
    const m = /<h3\b[^>]*>([\s\S]*?)<\/h3>[\s\S]*?<span\b[^>]*>([\s\S]*?)<\/span>/i.exec(part);
    if (!m) continue;
    const name = clean(stripTags(m[1]!)).toUpperCase();
    const counter = parseCounter(stripTags(m[2]!));
    if (name.includes("HISSI")) status.lifts = counter;
    else if (name.includes("RINTEE")) status.slopes = counter;
  }
  if (!status.lifts && !status.slopes) throw new ParseError("Hissi- ja rinnelaskureita ei löytynyt sivulta");

  const top = page.indexOf("page-header__cards--top");
  if (top >= 0) {
    for (const m of page.slice(top, top + 5000).matchAll(/<(\w+)\b[^>]*box--rectangle[^>]*>([\s\S]*?)<\/\1>/gi)) {
      const text = clean(stripTags(m[2]!));
      if (/^T[ÄA]N[ÄA][ÄA]N/i.test(text)) {
        status.today = parseHoursText(text, "sivu");
        break;
      }
    }
  }
  return status;
}

/** Ota yhteyttä -sivun aukiolotaulukko (Ma–Su). */
export function parseWeeklyHours(page: string): Weekly {
  const heading = page.search(/id=["']?aukiolot\b/i);
  const table = heading >= 0 ? /<table\b[\s\S]*?<\/table>/i.exec(page.slice(heading)) : null;
  if (!table) throw new ParseError("Aukiolotaulukkoa ei löytynyt");
  const weekly: Weekly = {};
  for (const row of table[0].matchAll(/<tr\b[\s\S]*?<\/tr>/gi)) {
    const cells = [...row[0].matchAll(/<(t[hd])\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((c) => clean(stripTags(c[2]!)));
    const day = WEEKDAYS[(cells[0] ?? "").toLowerCase().slice(0, 2)];
    const text = cells[1];
    if (day === undefined || text === undefined) continue;
    const hours = parseHoursText(text, "viikko");
    if (hours) weekly[day] = hours;
    else if (["", "-", "–"].includes(text)) weekly[day] = { opens: null, closes: null, source: "viikko", note: null, link: null };
  }
  if (!Object.keys(weekly).length) throw new ParseError("Aukiolotaulukko oli tyhjä");
  return weekly;
}

// --- Tiedotteet -----------------------------------------------------------

function resolveYear(day: string, month: string, year: string | undefined, ref: string): string | null {
  if (year) return makeDay(Number(year), Number(month), Number(day));
  const refYear = Number(ref.slice(0, 4));
  const candidate = makeDay(refYear, Number(month), Number(day));
  if (candidate && candidate < addDays(ref, -60)) return makeDay(refYear + 1, Number(month), Number(day));
  return candidate;
}

function dateRange(m: RegExpExecArray, ref: string): string[] | null {
  const [, d1, m1, y1, d2, m2, y2] = m;
  if (d2 && m2) {
    const end = resolveYear(d2, m2, y2, ref);
    if (!end) return null;
    let start = m1
      ? resolveYear(d1!, m1, y1 ?? (Number(m1) <= Number(m2) ? y2 : undefined), ref)
      : makeDay(Number(end.slice(0, 4)), Number(end.slice(5, 7)), Number(d1));
    if (start && start > end && start.slice(0, 4) === end.slice(0, 4)) {
      start = makeDay(Number(end.slice(0, 4)) - 1, Number(start.slice(5, 7)), Number(start.slice(8)));
    }
    if (!start || start > end || addDays(start, 120) < end) return null;
    const days: string[] = [];
    for (let day = start; day <= end; day = addDays(day, 1)) days.push(day);
    return days;
  }
  if (!m1) return null;
  const day = resolveYear(d1!, m1, y1, ref);
  return day ? [day] : null;
}

/** "Jouluaatto Suljettu" → "Jouluaatto", "TI Loppiainen" → "Loppiainen". */
function noteFrom(text: string): string | null {
  const run: string[] = [];
  for (const word of text.match(/[A-Za-zÅÄÖåäö]+/g) ?? []) {
    const lower = word.toLowerCase();
    const usable =
      word.length >= 3 &&
      word[0] !== word[0]!.toLowerCase() &&
      !/^(suljettu|kiinni)$/i.test(word) &&
      !DAY_NAMES.test(word) &&
      !SKIP_WORDS.has(lower) &&
      !lower.startsWith("sveitsi") &&
      !lower.startsWith("hiihtokesk") &&
      word !== word.toUpperCase();
    if (usable) run.push(word);
    else if (run.length) break;
  }
  return run.join(" ") || null;
}

function paragraphs(content: string): string[] {
  const html = content.replace(/<br\b[^>]*>/gi, "\n");
  const found = [...html.matchAll(/<(p|li|h2|h3|h4)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => m[2]!);
  return (found.length ? found : [html])
    .flatMap((block) => stripTags(block).split("\n"))
    .map(clean)
    .filter(Boolean);
}

/**
 * Tiedotteen päiväkohtaiset poikkeukset: "24.12. Jouluaatto Suljettu", "26.-27.12. 10-18",
 * "KE 25.2. 12-20.30" sekä jakso "Hiihtoloman aukioloajat 16.2.-22.2.2026" + "MA-PE 10-20".
 */
export function parsePost(content: string, published: string, link: string | null = null): Exceptions {
  const result: Exceptions = {};
  let skipSection = false;
  let period: string[] | null = null;
  for (const paragraph of paragraphs(content)) {
    // "23.12. rinteet SULJETTU / vuokraamo ... 18-20": vain ensimmäinen osa koskee rinteitä.
    const line = paragraph.split(" / ")[0]!;
    const match = DATES.exec(line);
    const dates = match ? dateRange(match, published) : null;
    const rest = match ? `${line.slice(0, match.index)} ${line.slice(match.index + match[0].length)}` : line;
    const hours = parseHoursText(rest, "poikkeus", null, link);

    if (!dates) {
      const wd = WEEKDAY_RANGE.exec(line);
      if (wd && hours && period && !skipSection) {
        const first = WEEKDAYS[wd[1]!.toLowerCase()]!;
        const last = WEEKDAYS[(wd[2] ?? wd[1]!).toLowerCase()]!;
        for (const day of period) if (first <= weekday(day) && weekday(day) <= last) result[day] = hours;
        continue;
      }
      if (line.endsWith(":") || !hours) {
        // Väliotsikko: "Snow Plaza parkki avoinna:", "Rinteet taas avoinna:"
        skipSection = NOT_SLOPES.test(line);
        period = null;
      }
      continue;
    }
    if (NOT_SLOPES.test(line) && !/rintee/i.test(line)) continue;
    if (skipSection) continue;
    if (!hours) {
      if (dates.length > 1 && /aukiolo/i.test(line)) period = dates;
      continue;
    }
    for (const day of dates) result[day] = { ...hours, note: noteFrom(rest) };
  }
  return result;
}

/** Vain hiihtokeskuksen oma osoite kelpaa: linkki päätyy sovellukseen. */
const safeLink = (link: unknown): string | null =>
  typeof link === "string" && link.startsWith("https://sveitsinhiihtokeskus.fi/") ? link : null;

/** Tiedotteet vanhimmasta uusimpaan: uudempi voittaa. */
export function parsePosts(posts: Post[]): Exceptions {
  const items: { date: string; id: number; content: string; link: string | null }[] = [];
  for (const post of posts) {
    const date = /^\d{4}-\d{2}-\d{2}/.exec(post?.date ?? "")?.[0];
    if (!date) continue;
    const title = clean(post.title?.rendered ?? "");
    const content = post.content?.rendered ?? "";
    if (NOT_SLOPES.test(title) || !OPENING_POST.test(`${title} ${content}`)) continue;
    const link = safeLink(post.link);
    items.push({ date, id: post.id ?? 0, content, link });
  }
  items.sort((a, b) => (a.date === b.date ? a.id - b.id : a.date < b.date ? -1 : 1));
  return Object.assign({}, ...items.map((i) => parsePost(i.content, i.date, i.link)));
}

export interface News {
  title: string;
  date: string;
  link: string;
}

/** Uusimman tiedotteen otsikko. Sivusto kirjoittaa osan otsikoista pienellä alkukirjaimella. */
export function latestNews(posts: Post[]): News | null {
  const found = posts.flatMap((post) => {
    const date = /^\d{4}-\d{2}-\d{2}T[\d:]+/.exec(post?.date ?? "")?.[0];
    const title = clean(stripTags(post?.title?.rendered ?? "")).slice(0, 200);
    const link = safeLink(post?.link);
    return date && title && link ? [{ title, date, link }] : [];
  });
  const news = found.sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  return news ? { ...news, title: news.title[0]!.toUpperCase() + news.title.slice(1), date: news.date.slice(0, 10) } : null;
}

/** "TÄNÄÄN Suljettu" > tiedotteen poikkeus > "TÄNÄÄN x-y" > viikkotaulukko. */
export function hoursFor(
  day: string, weekly: Weekly, exceptions: Exceptions, header: Hours | null, headerDay: string | null,
): Hours | null {
  const today = headerDay === day ? header : null;
  if (today && today.opens === null) return today;
  return exceptions[day] ?? today ?? weekly[weekday(day)] ?? null;
}
