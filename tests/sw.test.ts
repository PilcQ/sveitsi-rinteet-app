import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, test } from "vitest";

/** Ajaa sw.js:n ja palauttaa sen fetch-käsittelijän vastauksen. */
function serviceWorker(cached: Record<string, string>, network: (url: string) => Promise<Response>) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const store = new Map(Object.entries(cached));
  const cache = {
    match: async (r: { url: string }) => (store.has(r.url) ? new Response(store.get(r.url)) : undefined),
    put: async (r: { url: string }, resp: Response) => void store.set(r.url, await resp.text()),
  };
  runInNewContext(readFileSync("public/sw.js", "utf8"), {
    self: { addEventListener: (name: string, fn: (e: unknown) => void) => (handlers[name] = fn) },
    caches: { open: async () => cache }, location: { origin: "https://x.fi" },
    fetch: (r: { url: string }) => network(r.url), URL, Response, Headers, AbortSignal, console,
  });
  return (path: string) => {
    let response: Promise<Response>;
    const waits: Promise<unknown>[] = [];
    const request = { url: `https://x.fi/${path}`, method: "GET", mode: "cors" };
    handlers.fetch!({ request, respondWith: (p: Promise<Response>) => (response = p), waitUntil: (p: Promise<unknown>) => waits.push(p) });
    return { text: response!.then((r) => r.text()), waits, store };
  };
}

test("versioitu tiedosto tulee heti muistista, vaikka verkko ei vastaa", async () => {
  const get = serviceWorker({ "https://x.fi/app.js?v=1": "muisti" }, () => new Promise(() => {}));
  expect(await get("app.js?v=1").text).toBe("muisti");
});

test("versioitu tiedosto tarkistetaan taustalla", async () => {
  const get = serviceWorker({ "https://x.fi/app.js?v=1": "vanha" }, async () => new Response("uusi"));
  const { text, waits, store } = get("app.js?v=1");
  expect(await text).toBe("vanha");
  await Promise.all(waits);
  expect(store.get("https://x.fi/app.js?v=1")).toBe("uusi");
});

test("uusi versio ja rinnetilanne haetaan verkosta", async () => {
  const get = serviceWorker({ "https://x.fi/app.js?v=1": "vanha", "https://x.fi/status.json": "vanha" }, async () => new Response("uusi"));
  expect(await get("app.js?v=2").text).toBe("uusi");
  expect(await get("status.json").text).toBe("uusi");
});
