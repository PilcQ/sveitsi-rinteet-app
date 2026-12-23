import { expect, test } from "vitest";
import { base64url, compare, vapidHeader } from "../supabase/functions/push/logic";

const now = new Date("2026-12-26T10:00:00+02:00");
const status = (lifts: number, slopes: number, change?: number, at = now) =>
  ({ updated: at.toISOString(), lifts: { open: lifts, change }, slopes: { open: slopes, change } });

test("ilmoitus vain, kun määrä kasvaa", () => {
  expect(compare({ lifts: null, slopes: null }, status(5, 4), now)).toEqual({ counts: { lifts: 5, slopes: 4 }, notify: false });
  expect(compare({ lifts: 5, slopes: 4 }, status(5, 4), now)!.notify).toBe(false);
  expect(compare({ lifts: 5, slopes: 4 }, status(4, 3), now)!.notify).toBe(false);
  expect(compare({ lifts: 5, slopes: 4 }, status(5, 5, 1), now)).toEqual({ counts: { lifts: 5, slopes: 5 }, notify: true });
  expect(compare({ lifts: 4, slopes: 4 }, status(5, 4), now)!.notify).toBe(true);
});
test("samojen rinteiden avaaminen uudelleen ei ilmoita", () => {
  expect(compare({ lifts: 0, slopes: 0 }, status(5, 4, 0), now)!.notify).toBe(false);
});
test("yöllä ja vanhalla tiedolla odotetaan", () => {
  const night = new Date("2026-12-26T06:59:00+02:00");
  expect(compare({ lifts: 5, slopes: 4 }, status(5, 5, 1, night), night)).toBeNull();
  expect(compare({ lifts: 5, slopes: 4 }, status(5, 5, 1, new Date("2026-12-26T08:30:00+02:00")), now)).toBeNull();
});
test("puuttuva laskuri säilyttää edellisen määrän", () => {
  expect(compare({ lifts: 5, slopes: 4 }, { ...status(5, 4), slopes: null }, now)!.counts).toEqual({ lifts: 5, slopes: 4 });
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
