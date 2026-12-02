import { Scanner } from '../../modules/scanner';
import type { Doc } from './docs';
import { tr } from './i18n';
import { sortieVolontaire } from './reglages';

export type Format = 'pdf' | 'image';
export type Qualite = 'petite' | 'moyenne' | 'normale' | 'max';

export const QUALITES: { id: Qualite; libelle: string; cote: number; jpeg: number }[] = [
  { id: 'petite', libelle: tr('Petite', 'Small'), cote: 1000, jpeg: 55 },
  { id: 'moyenne', libelle: tr('Moyenne', 'Medium'), cote: 1500, jpeg: 65 },
  { id: 'normale', libelle: tr('Normale', 'Normal'), cote: 2000, jpeg: 75 },
  { id: 'max', libelle: 'Max', cote: 0, jpeg: 92 },
];

const nettoyer = (nom: string) => nom.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'scan';

/** Prépare les fichiers à envoyer ou enregistrer ; rend leurs chemins (dans le cache). */
async function preparer(doc: Doc, format: Format, qualite: Qualite, pages?: string[]): Promise<string[]> {
  const q = QUALITES.find((x) => x.id === qualite)!;
  const base = `${Scanner.dossier()}/../cache_export/${Date.now()}`;
  const nom = nettoyer(doc.nom);
  const choisies = doc.pages.filter((p) => !pages || pages.includes(p.id));
  if (format === 'pdf') {
    const dest = `${base}/${nom}.pdf`;
    await Scanner.pdf(choisies.map((p) => p.rendu), dest, q.cote, q.jpeg);
    return [dest];
  }
  const sorties: string[] = [];
  for (let i = 0; i < choisies.length; i++) {
    const suffixe = choisies.length > 1 ? `_${i + 1}` : '';
    const dest = `${base}/${nom}${suffixe}.jpg`;
    await Scanner.compresser(choisies[i].rendu, q.cote, q.jpeg, dest);
    sorties.push(dest);
  }
  return sorties;
}

export async function partager(doc: Doc, format: Format, qualite: Qualite, pages?: string[]) {
  const fichiers = await preparer(doc, format, qualite, pages);
  sortieVolontaire();
  Scanner.partager(fichiers, format === 'pdf' ? 'application/pdf' : 'image/jpeg', doc.nom);
}

/** Copie dans Téléchargements/PixelScan ; rend un libellé pour l'utilisateur. */
export async function enregistrer(doc: Doc, format: Format, qualite: Qualite, pages?: string[]): Promise<string> {
  const fichiers = await preparer(doc, format, qualite, pages);
  let dernier = '';
  for (const f of fichiers) {
    const nom = f.split('/').pop()!;
    dernier = await Scanner.enregistrer(f, nom, format === 'pdf' ? 'application/pdf' : 'image/jpeg');
  }
  await Promise.all(fichiers.map((f) => Scanner.supprimer(f)));
  // le module rend « PixelScan/<nom final> » (Android peut ajouter « (1) » si le nom existe déjà)
  return fichiers.length > 1
    ? tr(`${fichiers.length} images dans Téléchargements/PixelScan`, `${fichiers.length} images in Downloads/PixelScan`)
    : `${tr('Téléchargements', 'Downloads')}/${dernier}`;
}
