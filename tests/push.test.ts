import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { base64url, compare, vapidHeader } from "../supabase/functions/push/logic";

const now = new Date("2026-12-26T11:00:00+02:00");
const day = { date: "2026-12-26", open: true, hours: "10–18", opens: "2026-12-26T08:00:00Z", closes: "2026-12-26T16:00:00Z" };
const status = (lifts: number, slopes: number, at = now) =>
  ({ updated: at.toISOString(), lifts: { open: lifts, total: 5 }, slopes: { open: slopes, total: 10 }, days: [day] });
const base = { lifts: 5, slopes: 4 };

test("avautumisesta ja sulkeutumisesta ilmoitetaan", () => {
  expect(compare({ lifts: null, slopes: null }, status(5, 4), now)).toEqual({ counts: base, changes: null });
  expect(compare(base, status(5, 4), now)!.changes).toBeNull();
  expect(compare(base, status(5, 5), now)).toEqual({ counts: { lifts: 5, slopes: 5 }, changes: { slopes: { from: 4, open: 5, total: 10 } } });
  expect(compare(base, status(4, 3), now)!.changes).toEqual({ lifts: { from: 5, open: 4, total: 5 }, slopes: { from: 4, open: 3, total: 10 } });
});
test("illan nollaus ei ole sulkeutuminen eikä aamu avautuminen", () => {
  const evening = new Date("2026-12-26T19:00:00+02:00");
  const reset = compare(base, status(0, 0, evening), evening)!;
  expect(reset).toEqual({ counts: base, changes: null });
  expect(compare(reset.counts, status(5, 4), now)!.changes).toBeNull();
  // Laskuri on vielä nollassa juuri avaamisen jälkeen.
  const opening = new Date("2026-12-26T10:10:00+02:00");
  expect(compare(base, status(0, 0, opening), opening)).toEqual({ counts: base, changes: null });
  // Ennen avaamista kerrottu uusi rinne ilmoitetaan heti.
  const morning = new Date("2026-12-26T08:00:00+02:00");
  expect(compare(base, status(5, 5, morning), morning)!.changes).toHaveProperty("slopes");
});
test("yöllä ja vanhalla tiedolla odotetaan", () => {
  const night = new Date("2026-12-26T06:59:00+02:00");
  expect(compare(base, status(5, 5, night), night)).toBeNull();
  expect(compare(base, status(5, 5, new Date("2026-12-26T09:30:00+02:00")), now)).toBeNull();
});
test("puuttuva laskuri säilyttää edellisen määrän", () => {
  expect(compare(base, { ...status(5, 4), slopes: null }, now)).toEqual({ counts: base, changes: null });
});

const sw = readFileSync("public/sw.js", "utf8");
const pushText = new Function("self", `${sw}; return pushText;`)({ addEventListener() {} }) as (...args: unknown[]) => { title: string; body: string };
const at = now.toISOString();

test("ilmoituksen teksti: rinteet ensin", () => {
  const slopes = { from: 4, open: 5, total: 10 };
  const lifts = { from: 5, open: 4, total: 5 };
  expect(pushText({ at, slopes, lifts }, status(4, 5), now, true)).toEqual({ title: "Rinteitä auki 5/10 (+1)", body: "Hissejä auki 4/5 (−1). Tänään 10–18." });
  expect(pushText({ at, slopes }, status(5, 5), now, false)).toEqual({ title: "Slopes open 5/10 (+1)", body: "Lifts open 5/5. Today 10–18." });
  expect(pushText({ at, lifts }, status(4, 4), now, true)).toEqual({ title: "Hissejä auki 4/5 (−1)", body: "Rinteitä auki 4/10. Tänään 10–18." });
});
test("ilmoituksen teksti ilman tuoretta muutosta tai yhteyttä", () => {
  expect(pushText({ at: "2026-12-25T10:00:00Z", slopes: { from: 1, open: 2, total: 10 } }, status(5, 4), now, true).title).toBe("Rinteitä auki 4/10");
  expect(pushText(null, undefined, now, true)).toEqual({ title: "Rinnetilanne muuttui", body: "Katso, mitä on auki." });
});
test("service workerin osoite ja avain ovat samat kuin sovelluksessa", () => {
  const users = readFileSync("public/users.js", "utf8");
  for (const name of ["USERS_API", "KEY"]) {
    const value = (text: string) => new RegExp(`const ${name} = "([^"]+)"`).exec(text)![1];
    expect(value(sw)).toBe(value(users));
  }
});
test("VAPID-otsakkeen allekirjoitus on oikein", async () => {
  const curve = { name: "ECDSA", namedCurve: "P-256" };
  const pair = (await crypto.subtle.generateKey(curve, true, ["sign", "verify"])) as CryptoKeyPair;
  const publicKey = base64url(new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer));
  const header = await vapidHeader("https://web.push.apple.com/abc", pair.privateKey, publicKey, "https://example.com/", now);
  const [, token, k] = /^vapid t=(.+), k=(.+)$/.exec(header)!;
  expect(k).toBe(publicKey);
  const [head, claims, signature] = token!.split(".");
  const bytes = (s: string) => Uint8Array.from(Buffer.from(s, "base64url"));
  expect(JSON.parse(Buffer.from(claims!, "base64url").toString())).toEqual({ aud: "https://web.push.apple.com", exp: now.getTime() / 1000 + 12 * 3600, sub: "https://example.com/" });
  expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pair.publicKey, bytes(signature!), new TextEncoder().encode(`${head}.${claims}`))).toBe(true);
});
