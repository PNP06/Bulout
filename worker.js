// Bull-Out sur bullout.ddlab.fr : Worker Cloudflare « bullout » du compte DD Lab.
// Il sert les fichiers du dépôt public PNP06/Bulout (branche main) depuis GitHub, sans Netlify.
// Une page et ses scripts viennent du même commit (URL /_rev/<sha>/…) : pas de mélange de versions
// pendant les 5 minutes de cache qui suivent une fusion. Si l'API GitHub ne répond pas, repli sur main.
// Le site ne reçoit et ne conserve aucune réponse : tout se calcule dans le navigateur.
// Déployer après chaque modification de ce fichier (la fusion seule ne met pas à jour le Worker).
const REPO = "https://raw.githubusercontent.com/PNP06/Bulout";
const HEAD_URL = "https://api.github.com/repos/PNP06/Bulout/commits/main";
const CANONICAL = "bullout.ddlab.fr";
const ALIASES = ["bulout.ddlab.fr"];
const TTL = 300;
const RELEASE = /^\/_rev\/([0-9a-f]{40})(\/.*)$/;
const HIDDEN = /^\/(\.|backups\/|archive v1\/|worker\.js$|wrangler\.jsonc$|readme)/i;
const TYPES = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8", json: "application/json; charset=utf-8",
  txt: "text/plain; charset=utf-8", svg: "image/svg+xml", png: "image/png",
  jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
  ico: "image/x-icon", woff2: "font/woff2", pdf: "application/pdf" };
const SECURITY = { "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "SAMEORIGIN",
  "permissions-policy": "camera=(), microphone=(), geolocation=()" };

function safePath(path) {
  try {
    const decoded = decodeURIComponent(path);
    if (HIDDEN.test(decoded) || decoded.includes("//") || decoded.includes("\\") || decoded.includes("\0")) return false;
    return !/(?:^|\/)\.{1,2}(?:\/|$)/.test(decoded);
  } catch {
    // Une URL mal encodée ne doit pas produire d'erreur 500.
    return false;
  }
}

// Appel mis en cache cinq minutes par Cloudflare, jamais par utilisateur.
async function mainRevision() {
  try {
    const res = await fetch(HEAD_URL, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "Bull-Out-Release-Resolver" },
      cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": TTL, "300-599": 0 } }
    });
    if (!res.ok) return null;
    const commit = await res.json();
    return /^[0-9a-f]{40}$/.test(commit?.sha || "") ? commit.sha : null;
  } catch { return null; }
}

function fromRepo(path, revision) {
  // Pas de 404 conservée en cache après un changement de version.
  return fetch(REPO + "/" + revision + path, {
    cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": TTL, "300-599": 0 } }
  });
}

// Seules les ressources d'une page (scripts, feuilles de style, images, icônes) sont épinglées au commit :
// la page et ce qu'elle charge viennent de la même version. Les liens <a> ne le sont pas, sinon le
// visiteur navigue sur /_rev/<sha>/… et un lien copié ou mis en favori resterait figé sur une vieille version.
// Les imports ES modules restent relatifs aux URLs /_rev/<sha>/… et héritent donc du même commit.
const RESSOURCE = /<(script|link|img|source)\b[^>]*>/gi;
function versionnerHTML(html, revision) {
  return html.replace(RESSOURCE, (balise) => balise.replace(/\b(src|href)\s*=\s*(["'])([^"']+)\2/gi, (original, attribut, quote, cible) => {
    if (/\brel\s*=\s*["']?(canonical|alternate)\b/i.test(balise)) return original;
    if (!cible || cible.startsWith("#") ||
        /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(cible) || cible.startsWith("/_rev/")) return original;
    const parties = /^([^?#]+)(.*)$/.exec(cible);
    if (!parties) return original;
    const chemin = parties[1].startsWith("/") ? parties[1] : "/" + parties[1];
    if (!safePath(chemin)) return original;
    return attribut + "=" + quote + "/_rev/" + revision + chemin + parties[2] + quote;
  }));
}

// CSP stricte sur la page qui contient les réponses (test.html) : seuls les scripts du site s'y exécutent.
// Ailleurs, une CSP de base : la traduction IT/EN charge les scripts de Google, et les deux questionnaires
// satiriques historiques ont du JavaScript inline ; les bloquer casserait ces pages sans rien protéger.
function contentSecurityPolicy(path) {
  let page = path;
  try { page = decodeURIComponent(path); } catch {}
  const base = ["object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'self'"];
  if (page !== "/test.html" && page !== "/test") return base.join("; ");
  return ["default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:", "img-src 'self' data: blob:", "connect-src 'self'", ...base].join("; ");
}

function responseHeaders(path, revision, immutable, ext) {
  const headers = new Headers(SECURITY);
  headers.set("content-type", TYPES[ext] || "application/octet-stream");
  headers.set("cache-control", immutable
    ? "public, max-age=31536000, immutable"
    : ext === "woff2" ? "public, max-age=86400" : "public, max-age=" + TTL);
  headers.set("content-security-policy", contentSecurityPolicy(path));
  headers.set("x-bullout-revision", revision);
  return headers;
}

function notFound() {
  const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page introuvable · Bull-Out</title><body style="font-family:system-ui;background:#f6efe2;color:#123a33;padding:3rem 1.5rem;max-width:40rem;margin:auto"><h1>Page introuvable</h1><p>Bull-Out · Prévention burn-out sans bullshit</p><p><a href="/" style="color:#b4512b">Retour à l'accueil</a></p></body></html>`;
  return new Response(html, { status: 404,
    headers: { ...SECURITY, "content-type": TYPES.html, "cache-control": "no-store",
      "content-security-policy": contentSecurityPolicy("/") } });
}

export default {
  async fetch(request) {
    if (!["GET", "HEAD"].includes(request.method))
      return new Response("Méthode non autorisée", {
        status: 405, headers: { ...SECURITY, Allow: "GET, HEAD", "cache-control": "no-store",
          "content-security-policy": contentSecurityPolicy("/") }
      });
    const url = new URL(request.url);
    if (ALIASES.includes(url.hostname)) {
      url.hostname = CANONICAL;
      return Response.redirect(url.toString(), 301);
    }
    let path = url.pathname;
    const pinned = RELEASE.exec(path);
    if (path.startsWith("/_rev/") && !pinned) return notFound();
    if (pinned) path = pinned[2];
    if (path.endsWith("/")) path += "index.html";
    if (!safePath(path)) return notFound();

    let ext = (path.split("/").pop().match(/\.([a-z0-9]+)$/i) || [])[1];
    const isDocument = !ext || ext.toLowerCase() === "html";
    const revision = pinned?.[1] || (isDocument ? await mainRevision() : null);
    // Si l'API GitHub est indisponible : maintenir le site disponible, avec
    // en-tête explicite main-fallback (cohérence de version non garantie).
    const sourceRevision = revision || "main";
    let res;
    try {
      res = await fromRepo(path, sourceRevision);
      if (res.status === 404 && !ext) {
        res = await fromRepo(path + ".html", sourceRevision);
        ext = "html";
      }
    } catch { return notFound(); }
    if (!res.ok) return notFound();

    const extension = (ext || "html").toLowerCase();
    const headers = responseHeaders(path, revision || "main-fallback", Boolean(pinned), extension);
    if (request.method === "HEAD") return new Response(null, { status: 200, headers });
    if (extension === "html") {
      const contenu = await res.text();
      return new Response(revision ? versionnerHTML(contenu, revision) : contenu,
        { status: 200, headers });
    }
    return new Response(res.body, { status: 200, headers });
  }
};
