import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { ToastAndroid } from 'react-native';
import { Scanner } from '../../modules/scanner';
import { COINS_PLEINS, nouveauBrouillon, setBrouillon, type Brouillon, type PageBrouillon } from './brouillon';
import { creerDoc, majDoc, nouvelId, rangerSource, rendrePage, type Page } from './docs';

export const CACHE = `${Scanner.dossier()}/../brouillon`;

/** Ouvre le viseur pour un nouveau document ou pour ajouter des pages. */
export function scanner(mode: Brouillon['mode'] = 'nouveau', docId?: string, carte = false) {
  nouveauBrouillon(mode, docId);
  setBrouillon((b) => ({ ...b, carte }));
  router.push('/viseur');
}

/** Choisit des photos dans la galerie puis passe au recadrage. */
export async function depuisGalerie(mode: Brouillon['mode'] = 'nouveau', docId?: string, ajouter = false) {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, quality: 1 });
  if (r.canceled || r.assets.length === 0) return false;
  if (!ajouter) nouveauBrouillon(mode, docId);
  const pages: PageBrouillon[] = [];
  for (const a of r.assets) {
    const id = nouvelId();
    const dest = `${CACHE}/g_${id}.jpg`;
    const [largeur, hauteur] = await Scanner.importer(a.uri, dest);
    const detectes = await Scanner.detecter(dest);
    pages.push({ id, source: dest, largeur, hauteur, coins: detectes ?? COINS_PLEINS, detectes });
  }
  setBrouillon((b) => ({ ...b, pages: [...b.pages, ...pages] }));
  return true;
}

/**
 * Importe un PDF : chaque page devient une page PixelScan (sans recadrage ni filtre).
 * Sans docId, crée un document nommé d'après le fichier ; rend son id.
 */
export async function depuisPdf(docId?: string, onAvance?: (texte: string) => void): Promise<string | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: false, multiple: false });
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  onAvance?.('Lecture du PDF…');
  let rendues;
  try {
    rendues = await Scanner.importerPdf(a.uri, CACHE, 2400);
  } catch (e) {
    ToastAndroid.show(`PDF illisible (${(e as Error).message})`, ToastAndroid.LONG);
    return null;
  }
  const id = docId ?? nouvelId();
  const pages: Page[] = [];
  for (let n = 0; n < rendues.length; n++) {
    onAvance?.(`Page ${n + 1} sur ${rendues.length}…`);
    const p = rendues[n];
    const pageId = nouvelId();
    const source = await rangerSource(id, pageId, p.chemin);
    pages.push(await rendrePage(id, {
      id: pageId, source, largeur: p.largeur, hauteur: p.hauteur, coins: null,
      filtre: 'original', luminosite: 0, contraste: 0,
    }));
  }
  if (docId) await majDoc(docId, (d) => ({ ...d, pages: [...d.pages, ...pages] }));
  else await creerDoc((a.name ?? 'Document').replace(/\.pdf$/i, ''), pages, id);
  return id;
}
