import { Scanner } from '../../modules/scanner';
import { ajouterRestaures, RACINE, tousLesDocs, type Doc, type Dossier } from './docs';
import { tr } from './i18n';
import { lireSignature, enregistrerSignature, type Signature } from './signature';

/** Fichier de sauvegarde prêt à être enregistré ou envoyé. */
export type Sauvegarde = { chemin: string; nom: string; taille: number; mime: string };

const lireJson = async <T,>(chemin: string): Promise<T | null> => {
  const t = await Scanner.lireTexte(chemin).catch(() => null);
  if (!t) return null;
  try { return JSON.parse(t) as T; } catch { return null; }
};

/**
 * Tous les documents (corbeille comprise), dossiers, signature et textes favoris dans un fichier.
 * Avec mot de passe : chiffré (AES-256), sinon un ZIP ordinaire.
 */
export async function creerSauvegarde(motDePasse: string | null): Promise<Sauvegarde> {
  const jour = new Date().toISOString().slice(0, 10);
  const nom = `PixelScan ${tr('sauvegarde', 'backup')} ${jour}.${motDePasse ? 'pixelscan' : 'zip'}`;
  const chemin = `${RACINE}/../cache_export/sauvegarde/${nom}`;
  const manifeste = JSON.stringify({
    app: 'PixelScan',
    version: 1,
    racine: RACINE,
    date: Date.now(),
    documents: tousLesDocs().filter((d) => !d.supprime).length,
  });
  const taille = await Scanner.sauvegarder(RACINE, chemin, manifeste, motDePasse);
  return { chemin, nom, taille, mime: motDePasse ? 'application/octet-stream' : 'application/zip' };
}

/** true si la sauvegarde demande un mot de passe ; ERR_BACKUP si ce n'est pas une sauvegarde PixelScan. */
export const demandeMotDePasse = (uri: string) => Scanner.sauvegardeChiffree(uri);

/** Ajoute les documents d'une sauvegarde à ceux de l'app (rien n'est remplacé ni effacé). */
export async function restaurerSauvegarde(uri: string, motDePasse: string | null) {
  const temp = `${RACINE}/../restauration`;
  try {
    const m = JSON.parse(await Scanner.ouvrirSauvegarde(uri, temp, motDePasse)) as { racine?: string };
    const ancienne = typeof m.racine === 'string' ? m.racine : RACINE;
    const chemin = (p: string) => (p?.startsWith(ancienne) ? RACINE + p.slice(ancienne.length) : p);
    const index = (await lireJson<Doc[]>(`${temp}/index.json`)) ?? [];
    const dossiers = ((await lireJson<(string | Dossier)[]>(`${temp}/dossiers.json`)) ?? [])
      .map((x) => (typeof x === 'string' ? { nom: x, icone: 'folder', couleur: '#6274FF' } : x));
    const r = await ajouterRestaures(Array.isArray(index) ? index : [], dossiers, temp, chemin);
    // la signature de la sauvegarde, seulement s'il n'y en a pas encore ici
    const sig = await lireJson<Signature>(`${temp}/signature.json`);
    if (sig && !(await lireSignature())) await enregistrerSignature(sig);
    return r;
  } finally {
    await Scanner.supprimer(temp).catch(() => false);
  }
}
