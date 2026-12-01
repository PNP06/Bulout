"use strict";

// Sauvegarde automatique de la progression dans le navigateur (memoire.js).
// Exécution : node --test tests/memoire.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const charger = () => import(pathToFileURL(path.resolve(__dirname, "..", "memoire.js")).href);

// Stockage factice au comportement de localStorage.
function faux({ plein = false, refuse = false } = {}) {
  const m = new Map();
  return {
    m,
    getItem(k) { if (refuse) throw new Error("SecurityError"); return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { if (refuse) throw new Error("SecurityError"); if (plein) throw new Error("QuotaExceededError"); m.set(k, String(v)); },
    removeItem(k) { if (refuse) throw new Error("SecurityError"); m.delete(k); }
  };
}

const progression = (extra = {}) => ({ format: "bull-out-progression-11", versionFormation: "2026-11-11-chapitres",
  chapitres: [0, 1, 2], bonnes: 0, dateDiplome: null, ouvert: false, reponses: {}, ...extra });
const le = new Date("2026-12-01T14:00:00Z");

test("aller-retour : ce qui est écrit est relu à l'identique, avec la date et l'écran", async () => {
  const M = await charger();
  const s = faux();
  assert.equal(M.ecrireMemoire(s, progression(), "#chapitre-4", le), "garde");
  const r = M.lireMemoire(s, new Date("2026-12-02T09:00:00Z"));
  assert.equal(r.etat, "ok");
  assert.equal(r.ou, "#chapitre-4");
  assert.equal(r.le.toISOString(), le.toISOString());
  assert.deepEqual(r.progression.chapitres, [0, 1, 2]);
  const brut = JSON.parse(s.m.get(M.CLE));
  assert.equal(brut.v, M.VERSION, "l'enveloppe est versionnée");
  assert.equal(brut.progression.format, "bull-out-progression-11", "le contenu garde son propre format, migré comme un fichier");
});

test("les réponses d'alerte ne sont jamais gardées", async () => {
  const M = await charger();
  const s = faux();
  M.ecrireMemoire(s, progression({ chapitres: [...Array(11).keys()], bonnes: 11, dateDiplome: "2026-12-01", ouvert: true,
    reponses: { A1: "3", BS2: "skip", alert1: "yes", alert4: "no" } }), "#questionnaire", le);
  const texte = s.m.get(M.CLE);
  assert.doesNotMatch(texte, /alert/);
  assert.deepEqual(M.lireMemoire(s, le).progression.reponses, { A1: "3", BS2: "skip" });
});

test("une progression vide efface la copie au lieu d'écrire", async () => {
  const M = await charger();
  const s = faux();
  M.ecrireMemoire(s, progression(), "#chapitre-1", le);
  assert.equal(M.ecrireMemoire(s, progression({ chapitres: [] }), "#formation", le), "vide");
  assert.equal(s.m.has(M.CLE), false);
  assert.equal(M.lireMemoire(s, le).etat, "vide");
});

test("désactiver la sauvegarde efface la copie et bloque les écritures ; réactiver les reprend", async () => {
  const M = await charger();
  const s = faux();
  M.ecrireMemoire(s, progression(), "#chapitre-1", le);
  assert.equal(M.choisirSauvegarde(s, false), true);
  assert.equal(s.m.has(M.CLE), false);
  assert.equal(M.sauvegardeActive(s), false);
  assert.equal(M.ecrireMemoire(s, progression(), "#chapitre-2", le), "inactive");
  assert.equal(s.m.has(M.CLE), false);
  M.choisirSauvegarde(s, true);
  assert.equal(M.ecrireMemoire(s, progression(), "#chapitre-2", le), "garde");
});

test("tout effacer retire la copie", async () => {
  const M = await charger();
  const s = faux();
  M.ecrireMemoire(s, progression(), "#chapitre-1", le);
  assert.equal(M.effacerMemoire(s), true);
  assert.equal(M.lireMemoire(s, le).etat, "vide");
});

test("une copie de plus de 90 jours est effacée à la lecture", async () => {
  const M = await charger();
  const s = faux();
  M.ecrireMemoire(s, progression(), "#chapitre-1", le);
  assert.equal(M.lireMemoire(s, new Date(le.getTime() + 89 * 864e5)).etat, "ok");
  assert.equal(M.lireMemoire(s, new Date(le.getTime() + 91 * 864e5)).etat, "perimee");
  assert.equal(s.m.has(M.CLE), false);
});

test("JSON abîmé ou enveloppe incomplète : effacée, sans planter", async () => {
  const M = await charger();
  for (const brut of ["{pas du json", JSON.stringify({ v: 1, le: "hier", progression: {} }), JSON.stringify({ v: 1, le: le.toISOString() }), JSON.stringify({ v: 0 }), "null"]) {
    const s = faux();
    s.setItem(M.CLE, brut);
    assert.equal(M.lireMemoire(s, le).etat, "illisible", brut);
    assert.equal(s.m.has(M.CLE), false, brut);
  }
});

test("une version plus récente de l'enveloppe (ancien code en cache) est laissée intacte", async () => {
  const M = await charger();
  const s = faux();
  const futur = JSON.stringify({ v: M.VERSION + 1, le: le.toISOString(), progression: {} });
  s.setItem(M.CLE, futur);
  assert.equal(M.lireMemoire(s, le).etat, "inconnue");
  assert.equal(s.m.get(M.CLE), futur);
});

test("stockage plein, refusé ou absent : aucun plantage", async () => {
  const M = await charger();
  assert.equal(M.ecrireMemoire(faux({ plein: true }), progression(), "#chapitre-1", le), "echec");
  assert.equal(M.ecrireMemoire(faux({ refuse: true }), progression(), "#chapitre-1", le), "inactive");
  assert.equal(M.lireMemoire(faux({ refuse: true }), le).etat, "vide");
  assert.equal(M.ecrireMemoire(null, progression()), "echec");
  assert.equal(M.lireMemoire(null).etat, "vide");
  assert.equal(M.stockageDisponible({ get localStorage() { throw new Error("SecurityError"); } }), null);
  assert.equal(M.stockageDisponible({ localStorage: faux({ plein: true }) }), null);
});

test("résumé lisible et adresse de reprise limitée aux écrans du parcours", async () => {
  const M = await charger();
  assert.equal(M.resumer(progression(), 11), "3 chapitres sur 11 validés");
  assert.equal(M.resumer(progression({ chapitres: [0] }), 11), "1 chapitre sur 11 validé");
  assert.equal(M.resumer(progression({ dateDiplome: "2026-12-01", ouvert: true, reponses: { A1: "1", A2: "2", alert1: "yes" } }), 11),
    "formation terminée, diplôme obtenu, 2 réponses au questionnaire");
  assert.equal(M.adresseReprise("#chapitre-7", "#formation"), "#chapitre-7");
  assert.equal(M.adresseReprise("#questionnaire", "#formation"), "#questionnaire");
  assert.equal(M.adresseReprise("#rapport-synthese", "#questionnaire"), "#questionnaire");
  assert.equal(M.adresseReprise("javascript:alert(1)", "#formation"), "#formation");
});
