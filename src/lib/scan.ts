import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { Scanner } from '../../modules/scanner';
import { nouvelId } from './docs';
import { COINS_PLEINS, nouveauBrouillon, setBrouillon, type Brouillon, type PageBrouillon } from './brouillon';

export const CACHE = `${Scanner.dossier()}/../brouillon`;

/** Ouvre le viseur pour un nouveau document ou pour ajouter des pages. */
export function scanner(mode: Brouillon['mode'] = 'nouveau', docId?: string) {
  nouveauBrouillon(mode, docId);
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
