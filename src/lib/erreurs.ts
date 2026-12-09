import { ToastAndroid } from 'react-native';
import { tr } from './i18n';

/** Codes renvoyés par le module natif en tête du message d'erreur (« ERR_PDF_READ: détail »). */
const MESSAGES: Record<string, string> = {
  ERR_PASSWORD: tr('Mot de passe incorrect, ou PDF protégé', 'Wrong password, or the PDF is protected'),
  ERR_PDF_READ: tr('PDF illisible ou abîmé', 'Unreadable or damaged PDF'),
  ERR_IMAGE_READ: tr('Image illisible', 'Unreadable image'),
  ERR_SAVE: tr('Enregistrement impossible : stockage plein ou inaccessible', 'Could not save: storage full or unavailable'),
  ERR_MEMORY: tr('Pas assez de mémoire. Essayez avec moins de pages ou une qualité plus basse', 'Not enough memory. Try fewer pages or a lower quality'),
  ERR_BACKUP: tr("Ce fichier n'est pas une sauvegarde PixelScan", 'This file is not a PixelScan backup'),
  ERR_CONTEXT: tr("L'app n'était pas prête, réessayez", 'The app was not ready, try again'),
};

/** Le code d'une erreur native, qu'il soit dans `code` ou au début du message. */
export function codeErreur(e: unknown): string | null {
  const x = e as { code?: string; message?: string } | null;
  if (x?.code && MESSAGES[x.code]) return x.code;
  const m = /ERR_[A-Z_]+/.exec(String(x?.message ?? e));
  return m && MESSAGES[m[0]] ? m[0] : null;
}

export function messageErreur(e: unknown, defaut = tr('Une erreur est survenue', 'Something went wrong')) {
  const code = codeErreur(e);
  return code ? MESSAGES[code] : defaut;
}

export function signaler(e: unknown, defaut?: string) {
  console.warn(e);
  ToastAndroid.show(messageErreur(e, defaut), ToastAndroid.LONG);
}

/** Lance `f` ; en cas d'erreur, un message clair plutôt qu'un plantage. Rend undefined si ça échoue. */
export async function essayer<R>(f: () => Promise<R>, defaut?: string): Promise<R | undefined> {
  try {
    return await f();
  } catch (e) {
    signaler(e, defaut);
    return undefined;
  }
}
