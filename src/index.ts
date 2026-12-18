import { refresh, toApi, type State } from "./status";

const KEY = "state-v1";

export async function handleStatus(kv: KVNamespace, now: Date, fetcher: typeof fetch): Promise<Response> {
  const state = (await kv.get<State>(KEY, "json")) ?? { next: { status: 0, schedule: 0, weather: 0 } };
  if (await refresh(state, now, fetcher)) {
    try {
      await kv.put(KEY, JSON.stringify(state));
    } catch (err) {
      // Tuore vastaus voidaan antaa, vaikka tallennus epäonnistuisi.
      console.warn(JSON.stringify({ message: "kv put failed", error: String(err) }));
    }
  }
  const body = toApi(state, now);
  if (!body) return Response.json({ error: "Tietoja ei saatu" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=60", "X-Content-Type-Options": "nosniff" } });
}

// Staattiset tiedostot palvelee Cloudflare suoraan public-kansiosta: tänne tulevat vain /api-pyynnöt.
export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== "/api/status") return new Response("Not found", { status: 404 });
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    return handleStatus(env.STATE, new Date(), (input, init) => fetch(input, init));
  },
} satisfies ExportedHandler<Env>;
