// Mémoire locale de la progression (formation + questionnaire).
// Tout reste dans le navigateur (localStorage) : rien n'est envoyé à un serveur.
// Le fichier de progression (bouton « Enregistrer ma progression ») reste le moyen
// de changer d'appareil ; cette mémoire évite seulement de tout perdre en fermant l'onglet.
//
// Format stocké, versionné indépendamment du format de progression :
//   { v: 1, le: "2026-12-01T14:05:00.000Z", ou: "#chapitre-3", progression: { format: "bull-out-progression-11", ... } }
// L'objet `progression` a exactement la forme du fichier téléchargé : il passe par la
// même fonction de reprise (restaurer) que le fichier, donc par les mêmes migrations.
// Module sans DOM : testé sous Node (tests/memoire.test.cjs).

export const CLE = "bull-out:progression";
export const CLE_CHOIX = "bull-out:sauvegarde-auto";
export const VERSION = 1;
// Au-delà, la copie est effacée : un appareil partagé ne garde pas des réponses sensibles indéfiniment,
// et des réponses sur « les quatre dernières semaines » n'ont plus de sens après trois mois.
export const DUREE_MAX_JOURS = 90;
const JOUR = 24 * 60 * 60 * 1000;
const TAILLE_MAX = 32000; // même plafond que le fichier de progression

// Les réponses aux questions d'alerte ne sont jamais gardées, ni dans le fichier ni ici.
export const sansAlertes = reponses => Object.fromEntries(
  Object.entries(reponses && typeof reponses === "object" && !Array.isArray(reponses) ? reponses : {})
    .filter(([nom]) => !nom.startsWith("alert")));

// localStorage peut être absent ou lever une exception (navigation privée, cookies bloqués, aperçu).
export function stockageDisponible(fenetre = globalThis) {
  try {
    const s = fenetre.localStorage;
    if (!s) return null;
    const test = "bull-out:test";
    s.setItem(test, "1");
    s.removeItem(test);
    return s;
  } catch { return null; }
}

const vide = p => !p || ((!Array.isArray(p.chapitres) || !p.chapitres.length) && !p.bonnes && !p.dateDiplome && !p.ouvert &&
  !Object.keys(p.reponses || {}).length);

export function sauvegardeActive(stockage) {
  if (!stockage) return false;
  try { return stockage.getItem(CLE_CHOIX) !== "non"; } catch { return false; }
}

// Désactiver efface aussi la copie déjà gardée.
export function choisirSauvegarde(stockage, active) {
  if (!stockage) return false;
  try {
    if (active) stockage.removeItem(CLE_CHOIX);
    else { stockage.setItem(CLE_CHOIX, "non"); stockage.removeItem(CLE); }
    return true;
  } catch { return false; }
}

export function effacerMemoire(stockage) {
  if (!stockage) return false;
  try { stockage.removeItem(CLE); return true; } catch { return false; }
}

// Écrit la progression. Une progression vide efface la copie (rien à reprendre).
// Retourne "garde", "vide", "inactive" ou "echec".
export function ecrireMemoire(stockage, progression, ou = "", maintenant = new Date()) {
  if (!stockage) return "echec";
  if (!sauvegardeActive(stockage)) return "inactive";
  try {
    if (vide(progression)) { stockage.removeItem(CLE); return "vide"; }
    const texte = JSON.stringify({ v: VERSION, le: maintenant.toISOString(), ou: typeof ou === "string" ? ou : "",
      progression: { ...progression, reponses: sansAlertes(progression.reponses) } });
    if (texte.length > TAILLE_MAX) return "echec";
    stockage.setItem(CLE, texte);
    return "garde";
  } catch { return "echec"; }
}

// Migrations de l'enveloppe. Le contenu (progression) est migré par restaurer(), comme un fichier.
function migrer(e) {
  // v1 : format actuel. Une future v2 ajoutera ici sa conversion depuis v1.
  return e?.v === VERSION ? e : null;
}

// Retourne { etat: "vide" | "ok" | "illisible" | "perimee" | "inconnue", ... }.
// Une copie illisible ou périmée est effacée ; une version plus récente (code en cache) est laissée intacte.
export function lireMemoire(stockage, maintenant = new Date()) {
  if (!stockage) return { etat: "vide" };
  let brut;
  try { brut = stockage.getItem(CLE); } catch { return { etat: "vide" }; }
  if (!brut) return { etat: "vide" };
  let e;
  try { e = JSON.parse(brut); } catch { effacerMemoire(stockage); return { etat: "illisible" }; }
  if (Number.isInteger(e?.v) && e.v > VERSION) return { etat: "inconnue" };
  e = migrer(e);
  const date = Date.parse(e?.le);
  if (!e || !Number.isFinite(date) || !e.progression || typeof e.progression !== "object") {
    effacerMemoire(stockage);
    return { etat: "illisible" };
  }
  if (maintenant.getTime() - date > DUREE_MAX_JOURS * JOUR) { effacerMemoire(stockage); return { etat: "perimee" }; }
  return { etat: "ok", le: new Date(date), ou: typeof e.ou === "string" ? e.ou : "", progression: e.progression };
}

// « 3 chapitres sur 11 validés, 24 réponses au questionnaire »
export function resumer(progression, nbChapitres) {
  const n = Array.isArray(progression?.chapitres) ? progression.chapitres.length : 0;
  const r = Object.keys(sansAlertes(progression?.reponses)).length;
  const morceaux = [];
  if (progression?.dateDiplome) morceaux.push("formation terminée, diplôme obtenu");
  else if (n) morceaux.push(`${n} chapitre${n > 1 ? "s" : ""} sur ${nbChapitres} validé${n > 1 ? "s" : ""}`);
  if (r) morceaux.push(`${r} réponse${r > 1 ? "s" : ""} au questionnaire`);
  else if (progression?.ouvert) morceaux.push("questionnaire ouvert");
  return morceaux.join(", ");
}

// Adresse de reprise : seulement un écran du parcours (jamais le rapport, recalculé à la demande).
export function adresseReprise(ou, repli) {
  return /^#(formation|modeles-resume|synthese|quiz-final|diplome|questionnaire|chapitre-[1-9][0-9]?)$/.test(ou || "") ? ou : repli;
}
