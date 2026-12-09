import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { Alert, ToastAndroid } from 'react-native';
import { Scanner } from '../../modules/scanner';
import { COINS_PLEINS, getBrouillon, nouveauBrouillon, setBrouillon, type Brouillon, type PageBrouillon } from './brouillon';
import { creerDoc, majDoc, nouvelId, pageTelleQuelle, rangerSource, type Page } from './docs';
import { tr } from './i18n';
import { sortieVolontaire } from './reglages';

export const CACHE = `${Scanner.dossier()}/../brouillon`;

/** Prépare les pages d'images (galerie, partage) ; une image illisible est sautée, avec un message. */
async function pagesDesImages(uris: string[]): Promise<PageBrouillon[]> {
  const pages: PageBrouillon[] = [];
  let ratees = 0;
  for (const uri of uris) {
    const id = nouvelId();
    const dest = `${CACHE}/g_${id}.jpg`;
    try {
      const [largeur, hauteur] = await Scanner.importer(uri, dest);
      const detectes = await Scanner.detecter(dest).catch(() => null);
      pages.push({ id, source: dest, largeur, hauteur, coins: detectes ?? COINS_PLEINS, detectes });
    } catch {
      ratees++;
    }
  }
  if (ratees) ToastAndroid.show(tr(`${ratees} image(s) illisible(s), ignorée(s)`, `${ratees} unreadable image(s) skipped`), ToastAndroid.LONG);
  return pages;
}

/** Ouvre le viseur pour un nouveau document ou pour ajouter des pages. */
export function scanner(mode: Brouillon['mode'] = 'nouveau', docId?: string, carte = false) {
  nouveauBrouillon(mode, docId);
  setBrouillon((b) => ({ ...b, carte }));
  router.push('/viseur');
}

/** Choisit des photos dans la galerie puis passe au recadrage. */
export async function depuisGalerie(mode: Brouillon['mode'] = 'nouveau', docId?: string, ajouter = false) {
  sortieVolontaire();
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, quality: 1 });
  if (r.canceled || r.assets.length === 0) return false;
  if (!ajouter) nouveauBrouillon(mode, docId);
  const pages = await pagesDesImages(r.assets.map((a) => a.uri));
  if (pages.length === 0) return false;
  setBrouillon((b) => ({ ...b, pages: [...b.pages, ...pages] }));
  return true;
}

/** Rend les pages d'un PDF et les range dans le document `id`. */
async function pagesDuPdf(uri: string, id: string, temp: string, avance?: (n: number, total: number) => void): Promise<Page[]> {
  const rendues = await Scanner.importerPdf(uri, temp, 2200);
  const pages: Page[] = [];
  for (let n = 0; n < rendues.length; n++) {
    avance?.(n + 1, rendues.length);
    const p = rendues[n];
    const pageId = nouvelId();
    const source = await rangerSource(id, pageId, p.chemin);
    pages.push(await pageTelleQuelle(id, { id: pageId, source, largeur: p.largeur, hauteur: p.hauteur }));
  }
  return pages;
}

/**
 * Importe des PDF : chaque page devient une page PixelScan (sans recadrage ni filtre).
 * Avec docId : toutes les pages vont à la fin de ce document.
 * Sans docId : un document par PDF, nommé d'après le fichier. Rend l'id du dernier document créé.
 */
export async function importerPdfs(fichiers: { uri: string; nom: string }[], docId?: string, onAvance?: (texte: string) => void) {
  let dernier: string | null = null;
  let echecs = 0;
  // dossier à part : un scan en cours (brouillon) n'est jamais touché par un import
  const temp = `${Scanner.dossier()}/../import_${nouvelId()}`;
  for (let k = 0; k < fichiers.length; k++) {
    const nom = fichiers[k].nom.replace(/\.pdf$/i, '');
    const prefixe = fichiers.length > 1 ? `${k + 1}/${fichiers.length} · ${nom}\n` : '';
    const id = docId ?? nouvelId();
    try {
      onAvance?.(`${prefixe}${tr('Lecture…', 'Reading…')}`);
      const pages = await pagesDuPdf(fichiers[k].uri, id, temp, (n, t) => onAvance?.(`${prefixe}${tr(`Page ${n} sur ${t}`, `Page ${n} of ${t}`)}`));
      if (pages.length === 0) continue;
      if (docId) await majDoc(docId, (d) => ({ ...d, pages: [...d.pages, ...pages] }));
      else await creerDoc(nom, pages, id, dateDuNom(nom));
      dernier = id;
    } catch {
      echecs++;
    }
  }
  Scanner.supprimer(temp).catch(() => false);
  if (echecs) ToastAndroid.show(tr(`${echecs} PDF illisible(s), ignoré(s)`, `${echecs} unreadable PDF(s) skipped`), ToastAndroid.LONG);
  else if (fichiers.length > 1) ToastAndroid.show(tr(`${fichiers.length} PDF importés`, `${fichiers.length} PDFs imported`), ToastAndroid.SHORT);
  return { dernier, nombre: fichiers.length - echecs };
}

/**
 * Choisit des PDF ou des images dans les fichiers du téléphone (Documents, Téléchargements, Drive…),
 * là où le sélecteur de photos ne va pas. Les images rejoignent le scan en cours et passent par le
 * recadrage ; les PDF sont importés tels quels (à la fin de `docId` en mode ajout, sinon un document
 * par PDF). Rend ce qui a été fait, pour savoir où aller ensuite.
 */
export async function depuisFichiers(
  mode: Brouillon['mode'] = 'nouveau',
  docId?: string,
  ajouter = false,
  onAvance?: (texte: string) => void,
): Promise<{ images: number; pdfs: number; dernier: string | null }> {
  sortieVolontaire();
  const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: false, multiple: true });
  const rien = { images: 0, pdfs: 0, dernier: null };
  if (r.canceled || !r.assets?.length) return rien;
  const estPdf = (a: { mimeType?: string | null; name?: string | null }) => a.mimeType === 'application/pdf' || /\.pdf$/i.test(a.name ?? '');
  const pdfs = r.assets.filter(estPdf);
  const images = r.assets.filter((a) => !estPdf(a) && ((a.mimeType ?? '').startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|bmp|gif)$/i.test(a.name ?? '')));
  let dernier: string | null = null;
  let nbImages = 0;
  if (images.length) {
    if (!ajouter) nouveauBrouillon(mode, docId);
    const pages = await pagesDesImages(images.map((a) => a.uri));
    if (pages.length) setBrouillon((b) => ({ ...b, pages: [...b.pages, ...pages] }));
    nbImages = pages.length;
  }
  if (pdfs.length) {
    const fait = await importerPdfs(pdfs.map((a) => ({ uri: a.uri, nom: a.name ?? 'Document' })), mode === 'ajout' ? docId : undefined, onAvance);
    dernier = fait.dernier;
    return { images: nbImages, pdfs: fait.nombre, dernier };
  }
  return { images: nbImages, pdfs: 0, dernier };
}

/** Images partagées vers l'app : elles passent par le recadrage comme un scan. */
export async function imagesPartagees(uris: string[]) {
  // un scan en cours n'est remplacé qu'avec l'accord de l'utilisateur
  if (getBrouillon().pages.length > 0) {
    const remplacer = await new Promise<boolean>((ok) => Alert.alert(
      tr('Un scan est en cours', 'A scan is in progress'),
      tr('Ses pages seront remplacées par les images reçues.', 'Its pages will be replaced by the images you shared.'),
      [
        { text: tr('Garder le scan', 'Keep the scan'), style: 'cancel', onPress: () => ok(false) },
        { text: tr('Remplacer', 'Replace'), style: 'destructive', onPress: () => ok(true) },
      ],
      { cancelable: true, onDismiss: () => ok(false) },
    ));
    if (!remplacer) return;
    await Scanner.supprimer(CACHE).catch(() => false);
  }
  nouveauBrouillon('nouveau');
  const pages = await pagesDesImages(uris);
  if (pages.length === 0) return;
  setBrouillon((b) => ({ ...b, pages }));
  router.push('/recadrage');
}

/** « TapScanner 28-09-2026-08:28 » ou « Scan 28-09-2026 08h28 » → date d'origine du scan. */
export function dateDuNom(nom: string): number | undefined {
  const m = nom.match(/(\d{2})-(\d{2})-(\d{4})[ -](\d{2})[:꞉h](\d{2})/);
  if (!m) return undefined;
  const t = new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]).getTime();
  return Number.isNaN(t) ? undefined : t;
}
