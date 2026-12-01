// CSP réellement servie par le Worker pour une page donnée, pour que les bancs navigateur
// (serveurs locaux) testent le site sous la même politique qu'en ligne.
import worker from "../worker.js";

export async function cspDuWorker(chemin) {
  const origine = globalThis.fetch;
  globalThis.fetch = async () => new Response("", { status: 200 });
  try {
    const r = await worker.fetch(new Request("https://bullout.ddlab.fr" + chemin, { method: "HEAD" }));
    return r.headers.get("content-security-policy");
  } finally { globalThis.fetch = origine; }
}
