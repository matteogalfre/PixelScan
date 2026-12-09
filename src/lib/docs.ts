import { useSyncExternalStore } from 'react';
import { Scanner, type Coins, type Filtre } from '../../modules/scanner';
import { lireSignature, type Signature } from './signature';
import { enFrancais, locale, pl } from './i18n';

/** Une page : la photo d'origine + ses réglages, et son rendu (redressé, filtré). */
export type Page = {
  id: string;
  source: string; // chemin absolu de la photo d'origine
  largeur: number;
  hauteur: number;
  coins: Coins | null; // null = image entière
  filtre: Filtre;
  luminosite: number;
  contraste: number;
  rendu: string; // JPEG redressé et filtré (≈ 2400 px)
  miniature: string; // ≈ 500 px
  annotations?: Annotation[];
  /** Quart de tour appliqué en dernier, en degrés (sens horaire). */
  rotation?: 0 | 90 | 180 | 270;
};

/**
 * Élément posé sur une page. x, y : coin haut-gauche, normalisés par la largeur et la
 * hauteur de la page. largeur (signature) et taille (hauteur du texte) : par la largeur.
 */
export type Annotation = {
  id: string;
  type: 'signature' | 'texte' | 'masque';
  x: number;
  y: number;
  largeur?: number;
  /** Hauteur du cache (caviardage), normalisée par la hauteur de la page. */
  hauteur?: number;
  taille?: number;
  texte?: string;
  couleur: string;
  police?: 'sans' | 'serif' | 'mono';
  /** Rotation autour du centre, en degrés (sens horaire). */
  angle?: number;
  gras?: boolean;
  /** Tracé de la signature, figé au moment où on la pose : la refaire plus tard ne change pas les anciens documents. */
  signature?: Signature;
};

export type Doc = {
  id: string; nom: string; cree: number; modifie: number; pages: Page[]; dossier?: string;
  /** Mis à la corbeille à cette date (ms) : caché partout, effacé pour de bon après 30 jours. */
  supprime?: number;
};

/** Durée de vie d'un document dans la corbeille. */
export const DUREE_CORBEILLE = 30 * 24 * 3600 * 1000;

export const RACINE = Scanner.dossier();
const INDEX = `${RACINE}/index.json`;
/** Copie de secours de l'index, écrite juste avant lui : l'un des deux est toujours entier. */
const SECOURS = `${RACINE}/index.json.bak`;

export const fichier = (chemin: string) => (chemin.startsWith('file://') ? chemin : `file://${chemin}`);
export const nouvelId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ---------- magasin en mémoire, synchronisé avec index.json ----------

/** Tous les documents, corbeille comprise ; `visibles` et `jetes` en sont des vues stables pour React. */
let docs: Doc[] = [];
let visibles: Doc[] = [];
let jetes: Doc[] = [];
let charge = false;
const abonnes = new Set<() => void>();
const notifier = () => {
  visibles = docs.filter((d) => !d.supprime);
  jetes = docs.filter((d) => d.supprime).sort((a, b) => b.supprime! - a.supprime!);
  abonnes.forEach((f) => f());
};

const lireIndex = async (chemin: string): Promise<Doc[] | null> => {
  const t = await Scanner.lireTexte(chemin).catch(() => null);
  if (!t) return null;
  try {
    const v = JSON.parse(t);
    return Array.isArray(v) ? (v as Doc[]) : null;
  } catch {
    return null;
  }
};

export async function chargerDocs() {
  if (charge) return;
  let lus = await lireIndex(INDEX);
  if (!lus && (await Scanner.lireTexte(INDEX).catch(() => null))) {
    // index abîmé (coupure pendant l'écriture…) : on le met de côté et on repart de la copie de secours
    await Scanner.copier(INDEX, `${RACINE}/index.abime_${Date.now().toString(36)}.json`).catch(() => {});
    lus = await lireIndex(SECOURS);
    if (lus) await Scanner.ecrireTexte(INDEX, JSON.stringify(lus));
  }
  docs = (lus ?? []).filter((d) => d && typeof d.id === 'string' && Array.isArray(d.pages));
  charge = true;
  // corbeille : ce qui y est depuis plus de 30 jours part pour de bon
  const perimes = docs.filter((d) => d.supprime && Date.now() - d.supprime > DUREE_CORBEILLE);
  if (perimes.length) {
    docs = docs.filter((d) => !perimes.includes(d));
    await sauver(docs);
    for (const d of perimes) await Scanner.supprimer(`${RACINE}/${d.id}`).catch(() => false);
  }
  // documents créés avant la règle « un nom par document » : le plus ancien garde son nom
  const vus = new Set<string>();
  let renomme = false;
  docs = [...docs].sort((a, b) => a.cree - b.cree).map((d) => {
    if (d.supprime) return d;
    let nom = d.nom.trim() || 'Document';
    for (let n = 2; vus.has(nom.toLocaleLowerCase('fr')); n++) nom = `${d.nom.trim() || 'Document'} (${n})`;
    vus.add(nom.toLocaleLowerCase('fr'));
    if (nom !== d.nom) renomme = true;
    return nom === d.nom ? d : { ...d, nom };
  });
  if (renomme) await sauver(docs);
  notifier();
}

async function sauver(nouveaux: Doc[]) {
  docs = nouveaux;
  notifier();
  const json = JSON.stringify(docs);
  await Scanner.ecrireTexte(SECOURS, json);
  await Scanner.ecrireTexte(INDEX, json);
}

const abonner = (f: () => void) => { abonnes.add(f); return () => { abonnes.delete(f); }; };

/** Documents affichés (hors corbeille). */
export function useDocs(): Doc[] {
  return useSyncExternalStore(abonner, () => visibles);
}

/** Documents dans la corbeille, les derniers jetés d'abord. */
export function useCorbeille(): Doc[] {
  return useSyncExternalStore(abonner, () => jetes);
}

/** Tous les documents, corbeille comprise (sauvegarde). */
export const tousLesDocs = () => docs;

export function useDoc(id: string | undefined): Doc | undefined {
  const tous = useDocs();
  return tous.find((d) => d.id === id);
}

export const getDoc = (id: string) => docs.find((d) => d.id === id);

// ---------- rendu ----------

export const RENDU_COTE = 2400;

/** Calcule le rendu et la miniature d'une page dans le dossier du document. */
async function jsonAnnotations(a: Annotation[]) {
  return JSON.stringify({ elements: a, signature: await lireSignature() });
}

/** Page sans retouche (PDF importé) : la source sert telle quelle de base. */
const brute = (p: Pick<Page, 'coins' | 'filtre' | 'luminosite' | 'contraste'>) =>
  !p.coins && p.filtre === 'original' && !p.luminosite && !p.contraste;

/** Image de la page sans annotations ni rotation (pour placer les annotations). */
export async function fondDePage(p: Page, dest: string): Promise<string> {
  if (!p.annotations?.length && !p.rotation) return p.rendu;
  if (brute(p)) return p.source;
  await Scanner.rendre(p.source, p.coins, p.filtre, p.luminosite, p.contraste, 1600, dest, 88);
  return dest;
}

/**
 * Recalcule le rendu d'une page à partir de sa source, dans cet ordre :
 * recadrage + filtre → annotations → rotation, puis la miniature.
 * Seul point où se fabrique un rendu : nouvelle page, retouche, annotation, rotation.
 */
export async function recalculer(docId: string, p: Omit<Page, 'rendu' | 'miniature'>): Promise<Page> {
  const v = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const rendu = `${RACINE}/${docId}/r_${p.id}_${v}.jpg`;
  const miniature = `${RACINE}/${docId}/m_${p.id}_${v}.jpg`;
  let courant = p.source;
  if (!brute(p)) {
    await Scanner.rendre(p.source, p.coins, p.filtre, p.luminosite, p.contraste, RENDU_COTE, rendu, 90);
    courant = rendu;
  }
  if (p.annotations?.length) {
    await Scanner.annoter(courant, rendu, await jsonAnnotations(p.annotations));
    courant = rendu;
  }
  if (p.rotation) {
    await Scanner.tourner(courant, p.rotation, rendu);
    courant = rendu;
  }
  await Scanner.compresser(courant, 500, 80, miniature);
  return { ...p, rendu: courant, miniature };
}

/** Enregistre les annotations d'une page et recalcule son rendu. */
export async function annoterPage(docId: string, page: Page, annotations: Annotation[]) {
  await remplacerPage(docId, await recalculer(docId, { ...page, annotations }));
}

export const rendrePage = recalculer;

/** Page venue d'un PDF : pas de recadrage ni de filtre, le rendu est la source elle-même. */
export async function pageTelleQuelle(docId: string, p: Omit<Page, 'rendu' | 'miniature' | 'coins' | 'filtre' | 'luminosite' | 'contraste'>): Promise<Page> {
  const miniature = `${RACINE}/${docId}/m_${p.id}_${Date.now().toString(36)}.jpg`;
  await Scanner.compresser(p.source, 500, 80, miniature);
  return { ...p, coins: null, filtre: 'original', luminosite: 0, contraste: 0, rendu: p.source, miniature };
}

/** Range la photo d'origine dans le dossier du document (si elle n'y est pas déjà). */
export async function rangerSource(docId: string, pageId: string, source: string): Promise<string> {
  const dest = `${RACINE}/${docId}/s_${pageId}.jpg`;
  if (source.replace('file://', '') === dest) return dest;
  return Scanner.deplacer(source, dest);
}

// ---------- opérations ----------

const cle = (nom: string) => nom.trim().toLocaleLowerCase('fr');

/** Un autre document porte-t-il déjà ce nom (sans tenir compte des majuscules) ? */
export function nomPris(nom: string, saufId?: string) {
  return docs.some((d) => d.id !== saufId && !d.supprime && cle(d.nom) === cle(nom));
}

/** Le nom tel quel s'il est libre, sinon « nom (2) », « nom (3) »… */
export function nomLibre(nom: string, saufId?: string) {
  const base = nom.trim() || 'Document';
  if (!nomPris(base, saufId)) return base;
  let n = 2;
  while (nomPris(`${base} (${n})`, saufId)) n++;
  return `${base} (${n})`;
}

export async function creerDoc(nom: string, pages: Page[], id = nouvelId(), cree = Date.now()): Promise<Doc> {
  // deux documents ne portent jamais le même nom (imports, extraction, création)
  const d: Doc = { id, nom: nomLibre(nom), cree, modifie: Date.now(), pages };
  await sauver([d, ...docs]);
  return d;
}

export async function majDoc(id: string, f: (d: Doc) => Doc) {
  await sauver(docs.map((d) => (d.id === id ? { ...f(d), modifie: Date.now() } : d)));
}

export async function renommer(id: string, nom: string) {
  await majDoc(id, (d) => ({ ...d, nom: nomLibre(nom, id) }));
}

async function supprimerFichiersPage(p: Page) {
  await Promise.all([p.rendu, p.miniature, p.source].map((f) => Scanner.supprimer(f).catch(() => false)));
}

/** Efface un document pour de bon (fichiers compris). */
export async function supprimerDoc(id: string) {
  await sauver(docs.filter((d) => d.id !== id));
  await Scanner.supprimer(`${RACINE}/${id}`);
}

/** Met des documents à la corbeille : ils disparaissent de l'app mais restent 30 jours. */
export async function jeter(ids: string[]) {
  const t = Date.now();
  await sauver(docs.map((d) => (ids.includes(d.id) ? { ...d, supprime: t } : d)));
}

/** Sort des documents de la corbeille (un nom repris entre-temps devient « nom (2) »). */
export async function restaurer(ids: string[]) {
  for (const id of ids) {
    const d = docs.find((x) => x.id === id);
    if (!d?.supprime) continue;
    const { supprime: _, ...remis } = d;
    // nomLibre regarde `docs` : chaque document remis compte pour les suivants
    docs = docs.map((x) => (x.id === id ? { ...remis, nom: nomLibre(remis.nom, id) } : x));
  }
  await sauver(docs);
}

/** Vide la corbeille (ou efface pour de bon les documents donnés). */
export async function viderCorbeille(ids?: string[]) {
  const cibles = docs.filter((d) => d.supprime && (!ids || ids.includes(d.id)));
  await sauver(docs.filter((d) => !cibles.includes(d)));
  for (const d of cibles) await Scanner.supprimer(`${RACINE}/${d.id}`).catch(() => false);
}

export async function supprimerPage(docId: string, pageId: string) {
  const d = getDoc(docId);
  const p = d?.pages.find((x) => x.id === pageId);
  if (!d || !p) return;
  if (d.pages.length === 1) { await jeter([docId]); return; }
  await majDoc(docId, (x) => ({ ...x, pages: x.pages.filter((y) => y.id !== pageId) }));
  await Scanner.supprimer(p.rendu);
  await Scanner.supprimer(p.miniature);
  await Scanner.supprimer(p.source);
}

export async function remplacerPage(docId: string, page: Page) {
  const ancienne = getDoc(docId)?.pages.find((p) => p.id === page.id);
  await majDoc(docId, (d) => ({ ...d, pages: d.pages.map((p) => (p.id === page.id ? page : p)) }));
  if (ancienne) {
    const garde = new Set([page.rendu, page.miniature, page.source]);
    if (!garde.has(ancienne.rendu)) await Scanner.supprimer(ancienne.rendu);
    if (!garde.has(ancienne.miniature)) await Scanner.supprimer(ancienne.miniature);
    if (!garde.has(ancienne.source)) await Scanner.supprimer(ancienne.source);
  }
}

export { supprimerFichiersPage };

// ---------- affichage ----------

export function nomParDefaut(d = new Date()) {
  const z = (n: number) => String(n).padStart(2, '0');
  return enFrancais
    ? `Scan ${z(d.getDate())}-${z(d.getMonth() + 1)}-${d.getFullYear()} ${z(d.getHours())}h${z(d.getMinutes())}`
    : `Scan ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}.${z(d.getMinutes())}`;
}

export function dateCourte(t: number) {
  return new Date(t).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
}

export const nbPages = (n: number) => `${n} ${pl(n, 'page', 'pages')}`;

// ---------- opérations sur les pages ----------

/** Quart de tour d'une page (sens horaire si sens > 0). */
export async function tournerPage(docId: string, pageId: string, sens: 1 | -1) {
  const p = getDoc(docId)?.pages.find((x) => x.id === pageId);
  if (!p) return;
  const rotation = ((((p.rotation ?? 0) + sens * 90) % 360) + 360) % 360 as Page['rotation'];
  await remplacerPage(docId, await recalculer(docId, { ...p, rotation }));
}

/** Copie une page juste après elle (fichiers dupliqués : chaque page reste indépendante). */
export async function dupliquerPage(docId: string, pageId: string) {
  const d = getDoc(docId);
  const p = d?.pages.find((x) => x.id === pageId);
  if (!d || !p) return;
  const id = nouvelId();
  const source = await Scanner.copier(p.source, `${RACINE}/${docId}/s_${id}.jpg`);
  const copie = await recalculer(docId, { ...p, id, source });
  await majDoc(docId, (x) => {
    const pages = [...x.pages];
    pages.splice(pages.findIndex((q) => q.id === pageId) + 1, 0, copie);
    return { ...x, pages };
  });
}

/** Range les fichiers d'une page dans le dossier d'un autre document. */
async function deplacerFichiers(p: Page, versDoc: string): Promise<Page> {
  const dossier = `${RACINE}/${versDoc}`;
  const nom = (f: string) => f.split('/').pop()!;
  const source = await Scanner.deplacer(p.source, `${dossier}/${nom(p.source)}`);
  const rendu = p.rendu === p.source ? source : await Scanner.deplacer(p.rendu, `${dossier}/${nom(p.rendu)}`);
  const miniature = await Scanner.deplacer(p.miniature, `${dossier}/${nom(p.miniature)}`);
  return { ...p, source, rendu, miniature };
}

/** Sort une page de son document pour en faire un document à part ; rend son id. */
export async function extrairePage(docId: string, pageId: string, nom: string): Promise<string | null> {
  const d = getDoc(docId);
  const p = d?.pages.find((x) => x.id === pageId);
  if (!d || !p || d.pages.length < 2) return null;
  const id = nouvelId();
  const deplacee = await deplacerFichiers(p, id);
  await majDoc(docId, (x) => ({ ...x, pages: x.pages.filter((q) => q.id !== pageId) }));
  await creerDoc(nom, [deplacee], id);
  if (d.dossier) await majDoc(id, (x) => ({ ...x, dossier: d.dossier }));
  return id;
}

/** Ajoute les pages de `deId` à la fin de `versId`, puis retire `deId`. */
export async function fusionner(deId: string, versId: string) {
  const de = getDoc(deId);
  if (!de || !getDoc(versId) || deId === versId) return;
  const pages: Page[] = [];
  for (const p of de.pages) pages.push(await deplacerFichiers(p, versId));
  await majDoc(versId, (x) => ({ ...x, pages: [...x.pages, ...pages] }));
  await supprimerDoc(deId);
}

// ---------- dossiers ----------

/** Un dossier : son nom (celui porté par les documents), son icône et sa couleur. */
export type Dossier = { nom: string; icone: string; couleur: string };
export const DOSSIER_DEFAUT = { icone: 'folder', couleur: '#6274FF' };

const FICHIER_DOSSIERS = `${RACINE}/dossiers.json`;
let metas: Dossier[] = [];
Scanner.lireTexte(FICHIER_DOSSIERS).then((t) => {
  if (!t) return;
  try {
    // ancien format : une simple liste de noms
    metas = (JSON.parse(t) as (string | Dossier)[]).map((x) => (typeof x === 'string' ? { nom: x, ...DOSSIER_DEFAUT } : x));
    notifier();
  } catch {
    // fichier abîmé : les dossiers portés par les documents restent visibles
  }
}, () => {});
const sauverMetas = () => Scanner.ecrireTexte(FICHIER_DOSSIERS, JSON.stringify(metas));

/** Dossiers connus : ceux décrits (même vides) et ceux portés par des documents. Triés par nom. */
export function useDossiers(): Dossier[] {
  const tous = useDocs();
  const par = new Map(metas.map((d) => [d.nom, d]));
  for (const d of tous) if (d.dossier && !par.has(d.dossier)) par.set(d.dossier, { nom: d.dossier, ...DOSSIER_DEFAUT });
  return [...par.values()].sort((a, b) => a.nom.localeCompare(b.nom, locale));
}

export async function creerDossier(d: Dossier) {
  metas = [...metas.filter((x) => x.nom !== d.nom), d];
  notifier();
  await sauverMetas();
}

export async function rangerDoc(docId: string, dossier: string | undefined) {
  await majDoc(docId, (d) => ({ ...d, dossier }));
}

/** Modifie un dossier (nom, icône, couleur), ou le supprime si `nouveau` est absent : ses documents restent, sans dossier. */
export async function modifierDossier(ancien: string, nouveau: Dossier | undefined) {
  metas = metas.filter((x) => x.nom !== ancien);
  if (nouveau) metas.push(nouveau);
  await sauverMetas();
  await sauver(docs.map((d) => (d.dossier === ancien ? { ...d, dossier: nouveau?.nom } : d)));
}

// ---------- restauration d'une sauvegarde ----------

/**
 * Ajoute les documents d'une sauvegarde déballée dans `temp` (leurs dossiers y sont rangés par id).
 * Un document déjà présent (même id) est laissé tel quel. `chemin` remet les chemins des pages
 * dans le dossier de cette installation.
 */
export async function ajouterRestaures(importes: Doc[], dossiersImportes: Dossier[], temp: string, chemin: (p: string) => string) {
  const presents = new Set(docs.map((d) => d.id));
  let ajoutes = 0, deja = 0, abimes = 0;
  const nouveaux: Doc[] = [];
  for (const d of importes) {
    if (!d || typeof d.id !== 'string' || !Array.isArray(d.pages)) { abimes++; continue; }
    if (presents.has(d.id)) { deja++; continue; }
    try {
      await Scanner.deplacer(`${temp}/${d.id}`, `${RACINE}/${d.id}`);
    } catch {
      abimes++;
      continue;
    }
    const pages = d.pages.map((p) => ({ ...p, source: chemin(p.source), rendu: chemin(p.rendu), miniature: chemin(p.miniature) }));
    nouveaux.push({ ...d, pages });
    presents.add(d.id);
    if (!d.supprime) ajoutes++;
  }
  // un nom déjà pris ici devient « nom (2) »
  for (const d of nouveaux) {
    docs = [{ ...d, nom: d.supprime ? d.nom : nomLibre(d.nom, d.id) }, ...docs];
  }
  const connus = new Set(metas.map((m) => m.nom));
  const enPlus = dossiersImportes.filter((m) => m && typeof m.nom === 'string' && !connus.has(m.nom));
  if (enPlus.length) {
    metas = [...metas, ...enPlus];
    await sauverMetas();
  }
  await sauver(docs);
  return { ajoutes, deja, abimes };
}
