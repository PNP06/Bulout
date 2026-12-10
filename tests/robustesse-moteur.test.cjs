"use strict";

// Banc de robustesse du moteur : 600 profils (aléatoires, tout bas, tout haut, extrêmes 0/4,
// pause satirique passée, « pas concerné·e » partout, alertes et contexte au hasard) passent dans le vrai
// moteur (script.js + absurde.js) puis dans le vrai rapport (rapport.js).
// Exécution : node --test tests/robustesse-moteur.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const ROOT = path.resolve(__dirname, "..");
const read = (n) => fs.readFileSync(path.join(ROOT, n), "utf8");
function debugApi(responses = null) {
  const form = responses && { querySelector(sel) { const m = /input\[name="([^"]+)"\]:checked/.exec(sel); const k = m?.[1];
      if (!k || !(k in responses)) return null; return { value: String(responses[k]) }; }, querySelectorAll() { return []; } };
  const window = { addEventListener() {}, innerHeight: 800 };
  const document = { querySelector(s) { return s === "#burnout-form" ? form : null; }, querySelectorAll() { return []; }, addEventListener() {},
    body: { className: "", classList: { contains() { return false; } } }, title: "t" };
  const ctx = { window, document, console: { debug() {}, warn() {}, error() {}, log() {} }, navigator: {}, location: { hash: "", pathname: "/test", href: "https://x.invalid/test" }, CustomEvent: class { constructor(t, o) { this.detail = o && o.detail; } } };
  document.dispatchEvent = () => {};
  vm.runInNewContext(read("bullshitometre-data.js"), ctx); vm.runInNewContext(read("absurde.js"), ctx); vm.runInNewContext(read("script.js"), ctx);
  return window.BullOutDebug;
}
function composerRapport() {
  const schema = read("schema.js").replace(/^export\s+/gm, "");
  const code = "const { schemaDouble, schemaColonne } = (() => {\n" + schema + "\nreturn { schemaDouble, schemaColonne };\n})();\n" + read("rapport.js")
    .replace(/^import\s+\{\s*chapitres\s*\}[^\n]*\n/m, "").replace(/^import\s+\{\s*schemaDouble[^\n]*\n/m, "");
  const root = { addEventListener() {}, querySelectorAll() { return []; }, querySelector() { return null; } };
  const document = { querySelector() { return root; }, addEventListener() {} };
  const window = { addEventListener() {} };
  const chapitres = Array.from({ length: 12 }, (_, i) => ({ court: "Chapitre " + (i + 1), piece: { nom: "Pièce " + (i + 1) } }));
  return new Function("document", "window", "chapitres", code + "\nreturn composer;")(document, window, chapitres);
}

function banc(SEED) {
  const api = debugApi(); const composer = composerRapport();
  const labels = ["0 - jamais", "1 - rarement", "2 - parfois", "3 - souvent", "4 - presque toujours"];
  let seed = SEED; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const N = 600; const pb = {};
  for (let k = 0; k < N; k++) {
    const mode = k % 4; // 0 aléatoire, 1 tout bas, 2 tout haut, 3 extrêmes
    const v = () => mode === 1 ? 0 : mode === 2 ? 4 : mode === 3 ? pick([0, 4]) : Math.floor(rnd() * 5);
    const d = {};
    for (const s of api.sections) s.questions.forEach((_, i) => d[s.id + (i + 1)] = mode === 1 && s.reversed ? 4 : mode === 2 && s.reversed ? 0 : v());
    api.strengthPart.questions.forEach((_, i) => d["G" + (i + 1)] = v());
    api.exchangePart.questions.forEach((_, i) => d["R" + (i + 1)] = v());
    api.rpsPart.questions.forEach((_, i) => d["RPS" + (i + 1)] = v());
    api.temporalPart.questions.forEach((q, i) => d["T" + (i + 1)] = Math.floor(rnd() * q.options.length));
    api.contextQuestions.forEach((_, i) => d["context" + (i + 1)] = rnd() < .3 ? "yes" : "no");
    api.alertQuestions.forEach((_, i) => d["alert" + (i + 1)] = rnd() < .1 ? "yes" : "no");
    const skipBS = rnd() < .15;
    api.bullshitPart.questions.forEach((q, i) => d["BS" + (i + 1)] = skipBS ? "skip" : k % 9 === 5 ? q.options.findIndex((o) => !o.w) : Math.floor(rnd() * q.options.length));
    api.humorReactionPart.questions.forEach((_, i) => d["HR" + (i + 1)] = skipBS ? 5 : Math.floor(rnd() * 6));
    (api.absurdeReactionPart?.questions || []).forEach((_, i) => d["RA" + (i + 1)] = skipBS ? 4 : Math.floor(rnd() * 5));
    let res, html, txtCopie; const eng = debugApi(d);
    try { res = eng.calculateResults(); if (res) { res.plans = eng.buildActionPlans(res); txtCopie = eng.buildResultText(res); } } catch (e) { (pb["moteur: " + e.message] ||= []).push(k); continue; }
    if (!res) { (pb["résultat null"] ||= []).push(k); continue; }
    if (!res.stakeholderRecommendations.length) (pb["C4 recommandation vide"] ||= []).push(k);
    if (/\bnull\s*%|\bundefined\b|\bNaN\b/.test(txtCopie || "")) (pb["C5 texte copié invalide"] ||= []).push(k);
    try { html = composer({ result: res, sections: api.sections, strengthPart: api.strengthPart, exchangePart: api.exchangePart, temporalPart: api.temporalPart, bullshitPart: api.bullshitPart, bsDims: [["meeting", "R"]], ratingLabels: labels }); }
    catch (e) { (pb["rapport: " + e.message.slice(0, 120)] ||= []).push(k); continue; }
    const txt = html.replace(/<[^>]+>/g, " ");
    for (const re of [/parler de le /, /\bà les\b/, /undefined/, /NaN/, /\bnull\b/, /\[object/, /Infinity/, /\s,\s*,/, /\bà le\b/, /\(\s*\)/]) { const m = txt.match(re); if (m) (pb["texte " + re + " : …" + txt.slice(Math.max(0, m.index - 60), m.index + 40).replace(/\s+/g, " ")] ||= []).push(k); }
    const cartes = html.split('<section class="rp-j" style="--c:').slice(1, 4);
    if (cartes.length !== 3) (pb["page 1 sans trois jauges"] ||= []).push(k);
    for (const c of cartes) { const jc = c.slice(0, c.indexOf('"')); const feux = [...c.split("</ul>")[0].matchAll(/<li style="--c:([^"]+)"/g)].map((m) => m[1]);
      const COUL = ["#1d5c50", "#d9a21b", "#e8794f", "#a8401c"]; const nj = COUL.indexOf(jc); const nf = Math.max(0, ...feux.map((f) => COUL.indexOf(f)));
      if (nj !== nf) (pb["jauge ≠ thème le plus lourd : " + c.match(/class="k"[^>]*>([^<]+)/)[1]] ||= []).push(k); }
    if (res.hasAlert && !/3114|professionnel de santé|avis médical/.test(html)) (pb["alerte sans conseil"] ||= []).push(k);
    if (!res.hasAlert && /class="rp-securite"/.test(html)) (pb["sécurité sans alerte"] ||= []).push(k);
    if (res.bullshit && !res.bullshit.skipped && res.bullshit.percent === null && /class="rp-bs-satire"/.test(html)) (pb["C5 bloc satire vide"] ||= []).push(k);
  }
  return pb;

}

for (const seed of [1, 7, 42]) {
  test(`600 profils (graine ${seed}) : aucun plantage, aucun « undefined », chaque jauge = son thème le plus lourd, sécurité si alerte`, () => {
    const pb = banc(seed);
    const lignes = Object.entries(pb).map(([k, v]) => `${v.length}× ${k} (ex. profil ${v[0]})`);
    assert.deepEqual(lignes, []);
  });
}
