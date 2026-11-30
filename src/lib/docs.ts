import { useSyncExternalStore } from 'react';
import { Scanner, type Coins, type Filtre } from '../../modules/scanner';
import { lireSignature } from './signature';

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
};

/**
 * Élément posé sur une page. x, y : coin haut-gauche, normalisés par la largeur et la
 * hauteur de la page. largeur (signature) et taille (hauteur du texte) : par la largeur.
 */
export type Annotation = {
  id: string;
  type: 'signature' | 'texte';
  x: number;
  y: number;
  largeur?: number;
  taille?: number;
  texte?: string;
  couleur: string;
};

export type Doc = { id: string; nom: string; cree: number; modifie: number; pages: Page[] };

export const RACINE = Scanner.dossier();
const INDEX = `${RACINE}/index.json`;

export const fichier = (chemin: string) => (chemin.startsWith('file://') ? chemin : `file://${chemin}`);
export const nouvelId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ---------- magasin en mémoire, synchronisé avec index.json ----------

let docs: Doc[] = [];
let charge = false;
const abonnes = new Set<() => void>();
const notifier = () => abonnes.forEach((f) => f());

export async function chargerDocs() {
  if (charge) return;
  const t = await Scanner.lireTexte(INDEX);
  docs = t ? (JSON.parse(t) as Doc[]) : [];
  charge = true;
  notifier();
}

async function sauver(nouveaux: Doc[]) {
  docs = nouveaux;
  notifier();
  await Scanner.ecrireTexte(INDEX, JSON.stringify(docs));
}

export function useDocs(): Doc[] {
  return useSyncExternalStore(
    (f) => { abonnes.add(f); return () => abonnes.delete(f); },
    () => docs,
  );
}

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

/** Page sans retouche (PDF importé) : la source sert telle quelle de rendu. */
const brute = (p: Page) => !p.coins && p.filtre === 'original' && !p.luminosite && !p.contraste;

/** Image de la page sans annotations (pour les placer) : la source, ou un rendu frais. */
export async function fondDePage(p: Page, dest: string): Promise<string> {
  if (!p.annotations?.length) return p.rendu;
  if (brute(p)) return p.source;
  await Scanner.rendre(p.source, p.coins, p.filtre, p.luminosite, p.contraste, 1600, dest, 88);
  return dest;
}

/** Enregistre les annotations d'une page et recalcule son rendu. */
export async function annoterPage(docId: string, page: Page, annotations: Annotation[]) {
  const v = Date.now().toString(36);
  const rendu = `${RACINE}/${docId}/r_${page.id}_${v}.jpg`;
  const miniature = `${RACINE}/${docId}/m_${page.id}_${v}.jpg`;
  let base = page.source;
  if (!brute(page)) {
    await Scanner.rendre(page.source, page.coins, page.filtre, page.luminosite, page.contraste, RENDU_COTE, rendu, 90);
    base = rendu;
  }
  let final = base;
  if (annotations.length) {
    await Scanner.annoter(base, rendu, await jsonAnnotations(annotations));
    final = rendu;
  }
  await Scanner.compresser(final, 500, 80, miniature);
  await remplacerPage(docId, { ...page, annotations, rendu: final, miniature });
}

export async function rendrePage(docId: string, p: Omit<Page, 'rendu' | 'miniature'>): Promise<Page> {
  const v = Date.now().toString(36);
  const rendu = `${RACINE}/${docId}/r_${p.id}_${v}.jpg`;
  const miniature = `${RACINE}/${docId}/m_${p.id}_${v}.jpg`;
  await Scanner.rendre(p.source, p.coins, p.filtre, p.luminosite, p.contraste, RENDU_COTE, rendu, 90);
  if (p.annotations?.length) await Scanner.annoter(rendu, rendu, await jsonAnnotations(p.annotations));
  await Scanner.compresser(rendu, 500, 80, miniature);
  return { ...p, rendu, miniature };
}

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

export async function creerDoc(nom: string, pages: Page[], id = nouvelId(), cree = Date.now()): Promise<Doc> {
  const d: Doc = { id, nom, cree, modifie: Date.now(), pages };
  await sauver([d, ...docs]);
  return d;
}

export async function majDoc(id: string, f: (d: Doc) => Doc) {
  await sauver(docs.map((d) => (d.id === id ? { ...f(d), modifie: Date.now() } : d)));
}

export async function renommer(id: string, nom: string) {
  await majDoc(id, (d) => ({ ...d, nom }));
}

async function supprimerFichiersPage(p: Page) {
  await Promise.all([p.rendu, p.miniature, p.source].map((f) => Scanner.supprimer(f).catch(() => false)));
}

export async function supprimerDoc(id: string) {
  await sauver(docs.filter((d) => d.id !== id));
  await Scanner.supprimer(`${RACINE}/${id}`);
}

export async function supprimerPage(docId: string, pageId: string) {
  const d = getDoc(docId);
  const p = d?.pages.find((x) => x.id === pageId);
  if (!d || !p) return;
  if (d.pages.length === 1) { await supprimerDoc(docId); return; }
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
  return `Scan ${z(d.getDate())}-${z(d.getMonth() + 1)}-${d.getFullYear()} ${z(d.getHours())}h${z(d.getMinutes())}`;
}

export function dateCourte(t: number) {
  return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const nbPages = (n: number) => `${n} page${n > 1 ? 's' : ''}`;
