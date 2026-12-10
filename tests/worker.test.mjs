import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import worker from "../worker.js";

const REV = "a".repeat(40);
const ROOT = "https://raw.githubusercontent.com/PNP06/Bulout/";
const API = "https://api.github.com/repos/PNP06/Bulout/commits/main";
const BASE = "https://bullout.ddlab.fr";
const originalFetch = globalThis.fetch;
const requests = [];

function mock({ apiStatus = 200 } = {}) {
  requests.length = 0;
  globalThis.fetch = async (target) => {
    const url = String(target);
    requests.push(url);
    if (url === API) {
      return new Response(JSON.stringify({ sha: REV }), { status: apiStatus, headers: { "content-type": "application/json" } });
    }
    const prefix = ROOT + (apiStatus === 200 ? REV : "main");
    const path = url.startsWith(prefix) ? url.slice(prefix.length) : null;
    if (path === "/index.html") {
      return new Response('<html><head><link href="styles.css"></head><body><a href="test.html#questionnaire">Test</a><a href="#intro">Intro</a><script src="script.js"></script><script src="https://ddlab.fr/pied.js"></script></body></html>', { status: 200 });
    }
    if (path === "/test.html") {
      return new Response('<html><head><script type="module" src="rapport.js"></script></head><body>Questionnaire</body></html>', { status: 200 });
    }
    if (path === "/rapport.js") return new Response('import "./schema.js";', { status: 200 });
    return new Response("Fichier absent", { status: 404 });
  };
}
test.after(() => { globalThis.fetch = originalFetch; });

test("les URL locales d'une page HTML sont épinglées au même SHA", async () => {
  mock();
  const response = await worker.fetch(new Request(BASE + "/"));
  const body = await response.text();
  assert.equal(response.status, 200);
  assert.match(body, new RegExp("/_rev/" + REV + "/styles\\.css"));
  // Les liens de navigation restent normaux : un lien copié ou mis en favori suit toujours main.
  assert.match(body, /<a href="test\.html#questionnaire">/);
  assert.match(body, new RegExp("/_rev/" + REV + "/script\\.js"));
  assert.match(body, /href="#intro"/);
  assert.match(body, /src="https:\/\/ddlab.fr\/pied.js"/);
  assert.equal(response.headers.get("x-bullout-revision"), REV);
  assert.ok(requests.includes(ROOT + REV + "/index.html"));
});

test("les modules JavaScript suivent la version d'origine sans accès à main", async () => {
  mock();
  const response = await worker.fetch(new Request(BASE + "/_rev/" + REV + "/rapport.js"));
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'import "./schema.js";');
  assert.deepEqual(requests, [ROOT + REV + "/rapport.js"]);
  assert.match(response.headers.get("cache-control"), /immutable/);
});

test("sur le questionnaire, la CSP interdit JavaScript inline et script tiers", async () => {
  mock();
  const response = await worker.fetch(new Request(BASE + "/test.html"));
  const csp = response.headers.get("content-security-policy");
  const scriptSrc = csp.split("; ").find(x => x.startsWith("script-src"));
  assert.equal(scriptSrc, "script-src 'self'");
  assert.match(csp, /object-src 'none'/);
});

test("ailleurs, la CSP de base laisse passer la traduction Google et les satires historiques", async () => {
  mock();
  const response = await worker.fetch(new Request(BASE + "/"));
  const csp = response.headers.get("content-security-policy");
  assert.doesNotMatch(csp, /script-src|default-src/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /frame-ancestors 'self'/);
});

test("la page introuvable garde le slogan", async () => {
  mock();
  const response = await worker.fetch(new Request(BASE + "/nexiste-pas.html"));
  assert.equal(response.status, 404);
  assert.match(response.headers.get("content-security-policy"), /object-src 'none'/);
  assert.match(await response.text(), /Prévention burn-out sans bullshit/);
});

test("les pages publiques utilisent un pied local avec le lien de mentions légales", async () => {
  const root = new URL("../", import.meta.url);
  const pages = (await readdir(root)).filter(name => name.endsWith(".html"));
  for (const page of pages) {
    const html = await readFile(new URL(encodeURIComponent(page), root), "utf8");
    assert.doesNotMatch(html, /<script[^>]+ddlab\.fr\/pied\.js/i, page);
  }
  const accueil = await readFile(new URL("index.html", root), "utf8");
  assert.match(accueil, /class="footer-droits"[^>]*>[^<]+<a href="https:\/\/ddlab\.fr"/);
  assert.match(accueil, /mentions-legales#bullout/);
});

test("les URL malformées et fichiers techniques ne provoquent pas d'erreur 500", async () => {
  mock();
  for (const path of ["/%E0%A4%A", "/.github/workflows/verification.yml",
                      "/_rev/nope/script.js", "/worker.js", "/backups/archive-v1/script.js",
                      "/documentation//index.html"]) {
    const response = await worker.fetch(new Request(BASE + path));
    assert.equal(response.status, 404, path);
  }
  assert.equal(requests.length, 0);
});

test("HEAD, méthodes refusées et alias restent compatibles", async () => {
  mock();
  const head = await worker.fetch(new Request(BASE + "/test.html", { method: "HEAD" }));
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
  const post = await worker.fetch(new Request(BASE + "/test.html", { method: "POST" }));
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("cache-control"), "no-store");
  const alias = await worker.fetch(new Request("https://bulout.ddlab.fr/test.html"));
  assert.equal(alias.status, 301);
  assert.equal(alias.headers.get("location"), BASE + "/test.html");
});

test("mode de repli explicite en cas de panne de l'API GitHub", async () => {
  mock({ apiStatus: 503 });
  const response = await worker.fetch(new Request(BASE + "/"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-bullout-revision"), "main-fallback");
  assert.match(await response.text(), /href="styles.css"/);
  assert.ok(requests.includes(ROOT + "main/index.html"));
});
