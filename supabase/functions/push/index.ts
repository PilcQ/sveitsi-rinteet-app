/**
 * Lähettää ilmoituksen, kun Sveitsissä avataan tai suljetaan rinteitä tai hissejä.
 * Tietokannan ajastus (pg_cron) kutsuu tätä 5 minuutin välein. Kutsun tunniste on taulussa private.push_config.
 * Ilmoituksessa ei ole sisältöä: puhelin hakee muutoksen itse (latest_push, public/sw.js).
 */
import postgres from "npm:postgres@3.4.7";
import { base64url, compare, vapidHeader, type Status } from "./logic.ts";

const SITE = "https://pilcq.github.io/sveitsi-rinteet-app/";
const TTL = 6 * 3600;
const BATCH = 50;
const CURVE = { name: "ECDSA", namedCurve: "P-256" };
const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });

/** Avainpari luodaan ensimmäisellä kutsulla, eikä yksityinen avain poistu tietokannasta. */
async function ensureKeys(): Promise<{ key: CryptoKey; publicKey: string }> {
  let [row] = await sql`select vapid_private, vapid_public from private.push_config`;
  if (!row.vapid_public) {
    const pair = await crypto.subtle.generateKey(CURVE, true, ["sign", "verify"]);
    const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
    const publicKey = base64url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
    await sql`update private.push_config set vapid_private = ${sql.json(jwk as never)}, vapid_public = ${publicKey} where vapid_public is null`;
    [row] = await sql`select vapid_private, vapid_public from private.push_config`;
  }
  return { key: await crypto.subtle.importKey("jwk", row.vapid_private, CURVE, false, ["sign"]), publicKey: row.vapid_public };
}

async function send(key: CryptoKey, publicKey: string, rows: { endpoint: string }[]) {
  const headers = new Map<string, string>(); // sama tunnus käy kaikille saman palvelun tilauksille
  const gone: string[] = [];
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    await Promise.all(rows.slice(i, i + BATCH).map(async ({ endpoint }) => {
      try {
        const origin = new URL(endpoint).origin;
        if (!headers.has(origin)) headers.set(origin, await vapidHeader(endpoint, key, publicKey, SITE, new Date()));
        const resp = await fetch(endpoint, {
          method: "POST",
          headers: { Authorization: headers.get(origin)!, TTL: String(TTL), Urgency: "normal", Topic: "rinteet" },
          redirect: "error",
          signal: AbortSignal.timeout(10_000),
        });
        if (resp.ok) sent++;
        else if (resp.status === 404 || resp.status === 410) gone.push(endpoint); // tilaus on päättynyt
        else {
          failed++;
          console.warn(origin, resp.status, (await resp.text()).slice(0, 200));
        }
      } catch (err) {
        failed++;
        console.warn(String(err));
      }
    }));
  }
  if (gone.length) await sql`delete from private.push_subscriptions where endpoint = any(${gone})`;
  return { sent, failed, removed: gone.length };
}

Deno.serve(async (req) => {
  const [config] = await sql`select secret from private.push_config`;
  if (!config || req.headers.get("x-push-secret") !== config.secret) return new Response("Forbidden", { status: 403 });
  const { key, publicKey } = await ensureKeys();
  // Kokeilu yhteen puhelimeen: {"test": "<tallennettu osoite>"}. Muille ei lähde mitään.
  const { test } = await req.json().catch(() => ({}));
  if (test) return Response.json(await send(key, publicKey, await sql`select endpoint from private.push_subscriptions where endpoint = ${String(test)}`));
  // Kysymysmerkin jälkeinen osa ohittaa GitHub Pagesin 10 minuutin välimuistin.
  const resp = await fetch(`${SITE}status.json?push=${Date.now()}`, { signal: AbortSignal.timeout(15_000) });
  if (!resp.ok) return Response.json({ error: `status ${resp.status}` }, { status: 502 });
  const status = (await resp.json()) as Status;
  // Rivi lukitaan, jotta kaksi samanaikaista kutsua ei lähetä samaa ilmoitusta.
  const changes = await sql.begin(async (tx) => {
    const [prev] = await tx`select lifts, slopes from private.push_config for update`;
    const result = compare({ lifts: prev.lifts, slopes: prev.slopes }, status, new Date());
    if (result) await tx`update private.push_config set lifts = ${result.counts.lifts}, slopes = ${result.counts.slopes}, checked_at = now()`;
    if (result?.changes) await tx`update private.push_config set event = ${tx.json({ ...result.changes, at: new Date().toISOString() } as never)}`;
    return result?.changes ?? null;
  });
  if (!changes) return Response.json({ changes });
  return Response.json({ changes, ...(await send(key, publicKey, await sql`select endpoint from private.push_subscriptions`)) });
});
