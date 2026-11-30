import * as DocumentPicker from 'expo-document-picker';
import { Scanner } from '../../modules/scanner';
import { RACINE } from './docs';

/** Un fichier choisi par l'utilisateur. */
export type Entree = { uri: string; nom: string; taille: number };
/** Le fichier produit par un outil, en attente d'être enregistré, partagé ou ouvert. */
export type Resultat = { chemin: string; nom: string; taille: number; avant?: number; mime: string; plusieurs?: string[] };

export type IdOutil = 'fusionner' | 'organiser' | 'compresser' | 'proteger' | 'deverrouiller' | 'images-pdf' | 'pdf-images' | 'numeroter';

export const OUTILS: { id: IdOutil; titre: string; detail: string; icone: string; couleur: string }[] = [
  { id: 'fusionner', titre: 'Fusionner des PDF', detail: 'Plusieurs PDF en un seul, dans l’ordre choisi', icone: 'git-merge-outline', couleur: '#6274FF' },
  { id: 'organiser', titre: 'Organiser les pages', detail: 'Retirer, réordonner, pivoter, extraire', icone: 'grid-outline', couleur: '#3DB6F2' },
  { id: 'compresser', titre: 'Compresser un PDF', detail: 'Plus léger pour l’envoyer par mail', icone: 'contract-outline', couleur: '#4CC38A' },
  { id: 'proteger', titre: 'Protéger par mot de passe', detail: 'Chiffrement AES 256 bits', icone: 'lock-closed-outline', couleur: '#FFB547' },
  { id: 'deverrouiller', titre: 'Retirer le mot de passe', detail: 'Avec le mot de passe actuel', icone: 'lock-open-outline', couleur: '#F7D046' },
  { id: 'images-pdf', titre: 'Images en PDF', detail: 'Des photos en un PDF A4', icone: 'images-outline', couleur: '#C77DFF' },
  { id: 'pdf-images', titre: 'PDF en images', detail: 'Chaque page en JPEG', icone: 'image-outline', couleur: '#FF7EB6' },
  { id: 'numeroter', titre: 'Numéroter les pages', detail: '« 1 / 12 » en bas de chaque page', icone: 'list-outline', couleur: '#9AA1B2' },
];

export const SORTIES = `${RACINE}/../cache_export/outils`;

export const sansExtension = (nom: string) => nom.replace(/\.[a-z0-9]+$/i, '');
const propre = (nom: string) => nom.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'document';
export const sortie = (nom: string) => `${SORTIES}/${Date.now().toString(36)}/${propre(nom)}`;

/** Choisit un ou plusieurs PDF (sélecteur d'Android, sans permission de stockage). */
export async function choisirPdf(plusieurs = false): Promise<Entree[]> {
  const r = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: false, multiple: plusieurs });
  if (r.canceled || !r.assets?.length) return [];
  return Promise.all(r.assets.map(async (a) => ({
    uri: a.uri,
    nom: a.name ?? 'document.pdf',
    taille: a.size ?? (await Scanner.tailleFichier(a.uri).catch(() => 0)),
  })));
}

export function taille(octets: number) {
  if (octets < 1024) return `${octets} o`;
  if (octets < 1024 * 1024) return `${Math.round(octets / 1024)} Ko`;
  return `${(octets / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;
}
