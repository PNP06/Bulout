// Sauvegarde automatique dans le navigateur, testée dans le vrai parcours (test.html) avec Chromium.
// Exécution : npm i --no-save --no-package-lock playwright && node tests/memoire-navigateur.mjs
// Vérifie : la formation et le questionnaire survivent à un rechargement, le bandeau de retour
// (« Reprendre où tu en étais » / « Recommencer »), l'effacement, le refus de la sauvegarde,
// l'absence des réponses d'alerte, et que le fichier de progression marche toujours.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { cspDuWorker } from "./csp-worker.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2" };
// test.html est servie avec la CSP stricte du Worker : une violation fait échouer le banc.
const CSP_TEST = await cspDuWorker("/test.html");
const serveur = createServer(async (req, res) => {
  const u = new URL(req.url, "http://127.0.0.1");
  const full = resolve(ROOT, decodeURIComponent(u.pathname).replace(/^\/+/, "") || "index.html");
  if (!full.startsWith(ROOT + sep) || !existsSync(full)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": MIME[extname(full)] || "application/octet-stream", "cache-control": "no-store",
    ...(full.endsWith(sep + "test.html") ? { "content-security-policy": CSP_TEST } : {}) });
  res.end(await readFile(full));
});
await new Promise(r => serveur.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${serveur.address().port}/test.html`;
const CLE = "bull-out:progression";

const lancer = o => chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"], ...o });
const browser = await lancer({ channel: "chrome" }).catch(() => lancer({}));
let echecs = 0;
const etape = async (nom, f) => {
  try { await f(); console.log("ok ·", nom); } catch (e) { echecs++; console.error("ÉCHEC ·", nom, "\n", e); }
};

try {
  const contexte = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await contexte.route("https://ddlab.fr/**", r => r.fulfill({ contentType: "text/javascript", body: "" }));
  const page = await contexte.newPage();
  const erreurs = [];
  page.on("pageerror", e => erreurs.push(e.message));
  page.on("console", m => { if (/Content Security Policy|Refused to/i.test(m.text())) erreurs.push("CSP : " + m.text()); });
  page.on("dialog", d => d.accept());
  // Vrai rechargement à chaque fois (un simple changement d'ancre ne recharge pas la page).
  const aller = async hash => {
    await page.goto("about:blank");
    await page.goto(base + hash, { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector("#espace-formation, #questionnaire") && document.documentElement.dataset.memoire);
  };
  const memoire = () => page.evaluate(k => JSON.parse(localStorage.getItem(k) || "null"), CLE);

  await etape("les titres de parties suivent le questionnaire et le contexte renvoie au chapitre 6", async () => {
    await aller("#questionnaire");
    const titres = await page.locator(".question-section .k").allTextContents();
    assert.ok(titres.length > 6);
    assert.deepEqual(titres, titres.map((_, i) => `Partie ${i + 1} sur ${titres.length}`));
    assert.equal(await page.locator('.question-section[data-part="context"] .part-src a').getAttribute("href"), "test.html#chapitre-6");
  });

  await etape("première visite : pas de bandeau, rien de gardé", async () => {
    await aller("#formation");
    assert.equal(await page.locator(".memoire-retour").count(), 0);
    assert.equal(await memoire(), null);
    assert.equal(await page.locator("[data-memoire-auto]").first().isChecked(), true);
  });

  await etape("valider le chapitre 1 le garde dans le navigateur", async () => {
    await aller("#chapitre-1");
    await page.evaluate(async () => {
      const { chapitres } = await import("./formation-contenu.js");
      chapitres[0].exo.situations.forEach((s, k) => document.querySelector(`button[data-sit="${k}"][data-choix="${s.bonne}"]`).click());
    });
    const m = await memoire();
    assert.equal(m.v, 1);
    assert.deepEqual(m.progression.chapitres, [0]);
    assert.equal(m.ou, "#chapitre-1");
  });

  await etape("au retour : bandeau, chapitre validé, « Reprendre où tu en étais » ramène au chapitre", async () => {
    await aller("");
    const bandeau = page.locator(".memoire-retour");
    await bandeau.waitFor();
    assert.match(await bandeau.innerText(), /1 chapitre sur 11 validé/);
    assert.match(await page.locator(".fo-rail-prog span").innerText().catch(async () => ""), /^$|1 \/ 11/);
    await page.click("[data-memoire-reprendre]");
    await page.waitForFunction(() => location.hash === "#chapitre-1");
    assert.equal(await page.locator(".memoire-retour").count(), 0);
    assert.match(await page.locator(".fo-rail-prog span").innerText(), /1 \/ 11 chapitres/);
  });

  await etape("questionnaire : les réponses survivent au rechargement, pas les réponses d'alerte", async () => {
    // Diplôme déjà obtenu : on part d'une copie gardée, comme un retour réel.
    await page.evaluate(k => localStorage.setItem(k, JSON.stringify({ v: 1, le: new Date().toISOString(), ou: "#questionnaire",
      progression: { format: "bull-out-progression-11", versionFormation: "2026-11-11-chapitres", versionQuestions: "2026-11-rps-v1",
        versionBullshitometre: "2026-11-bs-v3", versionReactionHumour: "2026-11-hr-v2", versionReactionAbsurde: "2026-11-ra-v1",
        chapitres: [...Array(11).keys()], bonnes: 11, dateDiplome: "2026-12-01", ouvert: true, reponses: { A1: "3" } } })), CLE);
    await aller("#questionnaire");
    await page.locator(".memoire-retour").waitFor();
    assert.equal(await page.locator('input[name="A1"][value="3"]').isChecked(), true);
    assert.equal(await page.locator("dialog.start-dialog").count(), 0, "pas de dialogue de départ quand on reprend");
    await page.evaluate(() => {
      document.querySelector('input[name="A2"][value="1"]').click();
      const alerte = document.querySelector('input[name^="alert"][value="yes"]');
      alerte.click();
    });
    const m = await memoire();
    assert.equal(m.progression.reponses.A2, "1");
    assert.equal(Object.keys(m.progression.reponses).some(k => k.startsWith("alert")), false);
    await aller("#questionnaire");
    assert.equal(await page.locator('input[name="A2"][value="1"]').isChecked(), true);
    assert.equal(await page.locator('input[name^="alert"]:checked').count(), 0);
    assert.match(await page.locator(".memoire-retour").innerText(), /2 réponses au questionnaire/);
  });

  await etape("depuis la formation, la sauvegarde garde les réponses du questionnaire", async () => {
    await page.evaluate(() => { location.hash = "#synthese"; });
    await page.waitForFunction(() => !document.querySelector("#espace-formation").hidden);
    const m = await memoire();
    assert.equal(m.progression.reponses.A2, "1");
    assert.equal(m.ou, "#synthese");
  });

  await etape("le fichier de progression marche toujours", async () => {
    const [telechargement] = await Promise.all([page.waitForEvent("download"), page.locator(".fo-rail [data-save]").click()]);
    const fichier = JSON.parse(await readFile(await telechargement.path(), "utf8"));
    assert.equal(fichier.format, "bull-out-progression-11");
    assert.equal(fichier.reponses.A1, "3");
    assert.equal(Object.keys(fichier.reponses).some(k => k.startsWith("alert")), false);
  });

  await etape("« Recommencer » efface tout et remet l'onglet à zéro", async () => {
    await aller("#questionnaire");
    await page.click(".memoire-retour [data-memoire-effacer]");
    await page.waitForFunction(() => location.hash === "#formation");
    assert.equal(await memoire(), null);
    assert.match(await page.locator(".fo-rail-prog span").innerText(), /0 \/ 11/);
    assert.equal(await page.locator(".memoire-retour").count(), 0);
    await aller("");
    assert.equal(await page.locator(".memoire-retour").count(), 0, "plus rien à reprendre");
  });

  await etape("décocher « Garder ma progression » : rien n'est gardé, même après une validation", async () => {
    await aller("#chapitre-2");
    await page.locator(".fo-rail [data-memoire-auto]").uncheck();
    assert.equal(await page.evaluate(() => localStorage.getItem("bull-out:sauvegarde-auto")), "non");
    await page.evaluate(async () => {
      const { chapitres } = await import("./formation-contenu.js");
      chapitres[1].exo.situations.forEach((s, k) => document.querySelector(`button[data-sit="${k}"][data-choix="${s.bonne}"]`).click());
    });
    assert.equal(await memoire(), null);
    await aller("#formation");
    assert.equal(await page.locator(".memoire-retour").count(), 0);
    assert.equal(await page.locator("[data-memoire-auto]").first().isChecked(), false, "le choix est retenu");
    await page.locator(".fo-rail [data-memoire-auto]").check();
    assert.equal(await page.evaluate(() => localStorage.getItem("bull-out:sauvegarde-auto")), null);
  });

  await etape("copie abîmée : effacée sans erreur", async () => {
    await page.evaluate(k => localStorage.setItem(k, "{abîmé"), CLE);
    await aller("");
    assert.equal(await page.locator(".memoire-retour").count(), 0);
    assert.equal(await memoire(), null);
  });

  await etape("navigateur sans stockage : le parcours marche et le dit", async () => {
    const prive = await browser.newContext();
    await prive.route("https://ddlab.fr/**", r => r.fulfill({ contentType: "text/javascript", body: "" }));
    await prive.addInitScript(() => Object.defineProperty(window, "localStorage", { get() { throw new DOMException("refusé", "SecurityError"); } }));
    const p2 = await prive.newPage();
    const err2 = [];
    p2.on("pageerror", e => err2.push(e.message));
    await p2.goto(base + "#formation", { waitUntil: "load" });
    await p2.waitForFunction(() => document.documentElement.dataset.memoire === "inactive");
    assert.equal(await p2.locator(".memoire-off").count() > 0, true);
    assert.deepEqual(err2, []);
    await prive.close();
  });

  await etape("ancienne sauvegarde : une satire entièrement passée ne casse pas le récapitulatif", async () => {
    await page.evaluate(k => {
      const bs = Object.fromEntries(Array.from({ length: 13 }, (_, i) => ["BS" + (i + 1), "skip"]));
      const hr = Object.fromEntries(Array.from({ length: 4 }, (_, i) => ["HR" + (i + 1), "5"]));
      const ra = { RA1: "4", RA2: "4" };
      localStorage.setItem(k, JSON.stringify({
        v: 1, le: new Date().toISOString(), ou: "#questionnaire",
        progression: {
          format: "bull-out-progression-11", versionFormation: "2026-11-11-chapitres",
          versionQuestions: "2026-11-rps-v1", versionBullshitometre: "2026-11-bs-v3",
          versionReactionHumour: "2026-11-hr-v2", versionReactionAbsurde: "2026-11-ra-v1",
          chapitres: [...Array(11).keys()], bonnes: 11,
          dateDiplome: "2026-12-01", ouvert: true, reponses: { ...bs, ...hr, ...ra }
        }
      }));
    }, CLE);
    await aller("#questionnaire");
    await page.evaluate(() => {
      const parties = [...document.querySelectorAll(".question-section")];
      const index = parties.findIndex(partie => partie.dataset.part === "BS");
      if (index < 0) throw new Error("Partie satirique introuvable");
      document.querySelector('.q-rail-left button[data-go="' + index + '"]').click();
    });
    assert.match(await page.locator('[data-part="BS"] .part-review').innerText(), /Partie passée/);
    assert.deepEqual(erreurs, []);
  });

  await etape("audit C7 : reprise fictive au chargement sans écraser l'écran sauvegardé, alertes ignorées et interface synchronisée", async () => {
    const horodatage = new Date(Date.now() - 3600 * 1000).toISOString();
    await page.evaluate(({ k, t }) => localStorage.setItem(k, JSON.stringify({
      v: 1, le: t, ou: "#chapitre-3",
      progression: {
        format: "bull-out-progression-11", versionFormation: "2026-11-11-chapitres",
        versionQuestions: "2026-11-rps-v1", versionBullshitometre: "2026-11-bs-v3",
        versionReactionHumour: "2026-11-hr-v2", versionReactionAbsurde: "2026-11-ra-v1",
        chapitres: [0, 1], bonnes: 0, dateDiplome: null, ouvert: false, reponses: {}
      }
    })), { k: CLE, t: horodatage });
    await aller("");
    const m = await memoire();
    assert.equal(m.ou, "#chapitre-3", "le chargement initial ne doit pas écraser l'écran sauvegardé");
    assert.equal(m.le, horodatage, "le chargement initial ne doit pas écraser la date de sauvegarde");

    // Reprise partielle du questionnaire (A1..A6 + B1..B2 + clé alert1 parasite ignorée).
    await page.evaluate(k => localStorage.setItem(k, JSON.stringify({
      v: 1, le: new Date().toISOString(), ou: "#questionnaire",
      progression: {
        format: "bull-out-progression-11", versionFormation: "2026-11-11-chapitres",
        versionQuestions: "2026-11-rps-v1", versionBullshitometre: "2026-11-bs-v3",
        versionReactionHumour: "2026-11-hr-v2", versionReactionAbsurde: "2026-11-ra-v1",
        chapitres: [...Array(11).keys()], bonnes: 11, dateDiplome: "2026-12-01", ouvert: true,
        reponses: { A1: "2", A2: "2", A3: "2", A4: "2", A5: "2", A6: "2", B1: "1", B2: "3", alert1: "yes" }
      }
    })), CLE);
    await aller("#questionnaire");
    assert.equal(await page.locator("#progress-count").textContent(), "8");
    assert.equal(await page.locator('input[name^="alert"]:checked').count(), 0);
    assert.equal(await page.locator('[data-part="B"]').isVisible(), true);
    assert.equal(await page.locator("#item-B3").isVisible(), true);
    assert.match(await page.locator(".memoire-retour").innerText(), /8 réponses au questionnaire/);
  });

  await etape("audit C1 : sur le bullshitomètre (5 choix), la touche 5 sélectionne « Pas concerné·e » et 0 est ignorée", async () => {
    await page.evaluate(() => {
      const parties = [...document.querySelectorAll(".question-section")];
      const index = parties.findIndex(partie => partie.dataset.part === "BS");
      document.querySelector('.q-rail-left button[data-go="' + index + '"]').click();
    });
    await page.locator("#item-BS1").waitFor({ state: "visible" });
    await page.keyboard.press("0");
    assert.equal(await page.locator('input[name="BS1"]:checked').count(), 0);
    await page.keyboard.press("5");
    assert.equal(await page.locator('input[name="BS1"][value="4"]').isChecked(), true);
  });

  await etape("aucune erreur JavaScript", async () => assert.deepEqual(erreurs, []));
} finally {
  await browser.close();
  serveur.close();
}
if (echecs) { console.error(`${echecs} étape(s) en échec`); process.exit(1); }
console.log("Sauvegarde dans le navigateur : toutes les étapes passent.");
