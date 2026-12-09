import { Scanner } from '../../modules/scanner';
import type { Doc } from './docs';
import { locale, tr } from './i18n';
import { sortieVolontaire } from './reglages';

export type Format = 'pdf' | 'image';
export type Qualite = 'petite' | 'moyenne' | 'normale' | 'max';

export const QUALITES: { id: Qualite; libelle: string; cote: number; jpeg: number }[] = [
  { id: 'petite', libelle: tr('Petite', 'Small'), cote: 1000, jpeg: 55 },
  { id: 'moyenne', libelle: tr('Moyenne', 'Medium'), cote: 1500, jpeg: 65 },
  { id: 'normale', libelle: tr('Normale', 'Normal'), cote: 2000, jpeg: 75 },
  { id: 'max', libelle: 'Max', cote: 0, jpeg: 92 },
];

/** Poids maximal d'un PDF (octets), pour les sites qui refusent les fichiers trop lourds. */
export const POIDS_MAX = [500 * 1024, 1024 * 1024, 2 * 1024 * 1024, 5 * 1024 * 1024];

/**
 * Réglages d'images du plus net au plus léger, pour viser un poids. On en essaie 3 ou 4
 * (dichotomie), pas les 9.
 */
export const ECHELLE: { cote: number; jpeg: number }[] = [
  { cote: 2200, jpeg: 82 }, { cote: 2000, jpeg: 75 }, { cote: 1700, jpeg: 70 }, { cote: 1500, jpeg: 64 },
  { cote: 1300, jpeg: 58 }, { cote: 1100, jpeg: 52 }, { cote: 950, jpeg: 46 }, { cote: 800, jpeg: 40 }, { cote: 650, jpeg: 34 },
];

/**
 * Le réglage le plus net dont le fichier tient sous `max` octets. `essayer(i, dest)` produit le
 * fichier du réglage i et rend son poids. Rend le chemin retenu, son poids, et si le poids est atteint
 * (sinon : le plus léger possible).
 */
export async function viserPoids(
  max: number, base: string, essayer: (r: { cote: number; jpeg: number }, dest: string) => Promise<number>,
): Promise<{ chemin: string; taille: number; atteint: boolean }> {
  const essais = new Map<number, { chemin: string; taille: number }>();
  const tenter = async (i: number) => {
    const chemin = `${base}.${i}.tmp`;
    const r = { chemin, taille: await essayer(ECHELLE[i], chemin) };
    essais.set(i, r);
    return r;
  };
  let bas = 0;
  let haut = ECHELLE.length - 1;
  let retenu = -1;
  while (bas <= haut) {
    const m = (bas + haut) >> 1;
    if ((await tenter(m)).taille <= max) { retenu = m; haut = m - 1; } else bas = m + 1;
  }
  const i = retenu >= 0 ? retenu : ECHELLE.length - 1;
  const choisi = essais.get(i) ?? (await tenter(i));
  await Promise.all([...essais.values()].filter((e) => e !== choisi).map((e) => Scanner.supprimer(e.chemin).catch(() => false)));
  const chemin = await Scanner.deplacer(choisi.chemin, base);
  return { chemin, taille: choisi.taille, atteint: retenu >= 0 };
}

export type Options = {
  format: Format;
  qualite: Qualite;
  /** Texte du filigrane anti-fraude, déjà composé (voir texteFiligrane). */
  filigrane?: string;
  /** Poids maximal du PDF, en octets. */
  poidsMax?: number;
};

/** « Copie pour l'agence X, dossier location, le 09/12/2026 » */
export function texteFiligrane(pourQui: string, date = new Date()) {
  const jour = date.toLocaleDateString(locale);
  const qui = pourQui.trim();
  return qui ? tr(`Copie pour ${qui}, le ${jour}`, `Copy for ${qui}, ${jour}`) : tr(`Copie du ${jour}`, `Copy, ${jour}`);
}

const nettoyer = (nom: string) => nom.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'scan';

/** Résultat d'une préparation : les fichiers, et les PDF qui n'ont pas pu descendre sous le poids voulu. */
type Prepares = { fichiers: string[]; tropLourds: { nom: string; taille: number }[] };

/** Prépare les fichiers à envoyer ou enregistrer ; rend leurs chemins (dans le cache). */
async function preparer(docs: Doc[], o: Options, pages?: string[]): Promise<Prepares> {
  const q = QUALITES.find((x) => x.id === o.qualite)!;
  const base = `${Scanner.dossier()}/../cache_export/${Date.now()}`;
  const fichiers: string[] = [];
  const tropLourds: Prepares['tropLourds'] = [];
  for (let d = 0; d < docs.length; d++) {
    const doc = docs[d];
    const nom = nettoyer(doc.nom);
    let images = doc.pages.filter((p) => !pages || pages.includes(p.id)).map((p) => p.rendu);
    if (o.filigrane) {
      const marquees: string[] = [];
      for (let i = 0; i < images.length; i++) {
        marquees.push(await Scanner.filigraner(images[i], `${base}/filigrane/${d}_${i}.jpg`, o.filigrane));
      }
      images = marquees;
    }
    if (o.format === 'pdf') {
      const dest = `${base}/${nom}.pdf`;
      if (o.poidsMax) {
        const r = await viserPoids(o.poidsMax, dest, (e, chemin) => Scanner.pdf(images, chemin, e.cote, e.jpeg));
        if (!r.atteint) tropLourds.push({ nom: doc.nom, taille: r.taille });
      } else {
        await Scanner.pdf(images, dest, q.cote, q.jpeg);
      }
      fichiers.push(dest);
      continue;
    }
    for (let i = 0; i < images.length; i++) {
      const suffixe = images.length > 1 ? `_${i + 1}` : '';
      const dest = `${base}/${nom}${suffixe}.jpg`;
      await Scanner.compresser(images[i], q.cote, q.jpeg, dest);
      fichiers.push(dest);
    }
  }
  return { fichiers, tropLourds };
}

const mime = (f: Format) => (f === 'pdf' ? 'application/pdf' : 'image/jpeg');

export async function partager(docs: Doc[], o: Options, pages?: string[]) {
  const r = await preparer(docs, o, pages);
  sortieVolontaire();
  Scanner.partager(r.fichiers, mime(o.format), docs.length === 1 ? docs[0].nom : 'PixelScan');
  return r.tropLourds;
}

/** Copie dans Téléchargements/PixelScan ; rend un libellé pour l'utilisateur. */
export async function enregistrer(docs: Doc[], o: Options, pages?: string[]): Promise<{ ou: string; tropLourds: Prepares['tropLourds'] }> {
  const r = await preparer(docs, o, pages);
  let dernier = '';
  for (const f of r.fichiers) {
    dernier = await Scanner.enregistrer(f, f.split('/').pop()!, mime(o.format));
  }
  await Promise.all(r.fichiers.map((f) => Scanner.supprimer(f)));
  // le module rend « PixelScan/<nom final> » (Android peut ajouter « (1) » si le nom existe déjà)
  const ou = r.fichiers.length > 1
    ? tr(`${r.fichiers.length} fichiers dans Téléchargements/PixelScan`, `${r.fichiers.length} files in Downloads/PixelScan`)
    : `${tr('Téléchargements', 'Downloads')}/${dernier}`;
  return { ou, tropLourds: r.tropLourds };
}
