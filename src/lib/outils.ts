import * as DocumentPicker from 'expo-document-picker';
import { Scanner } from '../../modules/scanner';
import { RACINE } from './docs';
import { enFrancais, locale, tr } from './i18n';
import { sortieVolontaire } from './reglages';

/** Un fichier choisi par l'utilisateur. */
export type Entree = { uri: string; nom: string; taille: number };
/** Le fichier produit par un outil, en attente d'être enregistré, partagé ou ouvert. */
export type Resultat = { chemin: string; nom: string; taille: number; avant?: number; mime: string; plusieurs?: string[] };

export type IdOutil = 'fusionner' | 'organiser' | 'compresser' | 'proteger' | 'deverrouiller' | 'images-pdf' | 'pdf-images' | 'numeroter';

export const OUTILS: { id: IdOutil; titre: string; detail: string; icone: string; couleur: string }[] = [
  { id: 'fusionner', titre: tr('Fusionner des PDF', 'Merge PDFs'), detail: tr('Plusieurs PDF en un seul, dans l’ordre choisi', 'Combine several PDFs into one'), icone: 'git-merge-outline', couleur: '#6274FF' },
  { id: 'organiser', titre: tr('Organiser les pages', 'Organize pages'), detail: tr('Retirer, réordonner, pivoter, extraire', 'Remove, reorder, rotate, extract'), icone: 'grid-outline', couleur: '#3DB6F2' },
  { id: 'compresser', titre: tr('Compresser un PDF', 'Compress a PDF'), detail: tr('Plus léger pour l’envoyer par mail', 'Smaller, easier to email'), icone: 'contract-outline', couleur: '#4CC38A' },
  { id: 'proteger', titre: tr('Protéger par mot de passe', 'Add a password'), detail: tr('Chiffrement AES 256 bits', '256-bit AES encryption'), icone: 'lock-closed-outline', couleur: '#FFB547' },
  { id: 'deverrouiller', titre: tr('Retirer le mot de passe', 'Remove the password'), detail: tr('Avec le mot de passe actuel', 'With the current password'), icone: 'lock-open-outline', couleur: '#F7D046' },
  { id: 'images-pdf', titre: tr('Images en PDF', 'Images to PDF'), detail: tr('Des photos en un PDF A4', 'Photos into an A4 PDF'), icone: 'images-outline', couleur: '#C77DFF' },
  { id: 'pdf-images', titre: tr('PDF en images', 'PDF to images'), detail: tr('Chaque page en JPEG', 'Each page as a JPEG'), icone: 'image-outline', couleur: '#FF7EB6' },
  { id: 'numeroter', titre: tr('Numéroter les pages', 'Number pages'), detail: tr('« 1 / 12 » en bas de chaque page', '“1 / 12” at the bottom of each page'), icone: 'list-outline', couleur: '#9AA1B2' },
];

export const SORTIES = `${RACINE}/../cache_export/outils`;

export const sansExtension = (nom: string) => nom.replace(/\.[a-z0-9]+$/i, '');
const propre = (nom: string) => nom.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'document';
export const sortie = (nom: string) => `${SORTIES}/${Date.now().toString(36)}/${propre(nom)}`;

/** Choisit un ou plusieurs PDF (sélecteur d'Android, sans permission de stockage). */
export async function choisirPdf(plusieurs = false): Promise<Entree[]> {
  sortieVolontaire();
  const r = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: false, multiple: plusieurs });
  if (r.canceled || !r.assets?.length) return [];
  return Promise.all(r.assets.map(async (a) => ({
    uri: a.uri,
    nom: a.name ?? 'document.pdf',
    taille: a.size ?? (await Scanner.tailleFichier(a.uri).catch(() => 0)),
  })));
}

export function taille(octets: number) {
  const [o, ko, mo] = enFrancais ? ['o', 'Ko', 'Mo'] : ['B', 'KB', 'MB'];
  if (octets < 1024) return `${octets} ${o}`;
  if (octets < 1024 * 1024) return `${Math.round(octets / 1024)} ${ko}`;
  return `${(octets / 1024 / 1024).toLocaleString(locale, { maximumFractionDigits: 1 })} ${mo}`;
}
