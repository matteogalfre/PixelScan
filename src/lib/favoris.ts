import { useSyncExternalStore } from 'react';
import { Scanner } from '../../modules/scanner';
import { enFrancais } from './i18n';

/** Textes souvent posés sur les formulaires (nom, adresse, « Lu et approuvé »…), gardés dans l'app. */
const FICHIER = `${Scanner.dossier()}/favoris.json`;
let liste: string[] | undefined;
/** Toujours le même tableau tant que rien n'est chargé : useSyncExternalStore exige un instantané stable. */
const AUCUN: string[] = [];
const abonnes = new Set<() => void>();

async function charger() {
  if (liste === undefined) {
    const t = await Scanner.lireTexte(FICHIER).catch(() => null);
    const defaut = enFrancais ? ['Lu et approuvé', 'Bon pour accord'] : ['Read and approved', 'Approved'];
    try { liste = t ? (JSON.parse(t) as string[]) : defaut; } catch { liste = defaut; }
    abonnes.forEach((f) => f());
  }
}

async function sauver(l: string[]) {
  liste = l;
  abonnes.forEach((f) => f());
  await Scanner.ecrireTexte(FICHIER, JSON.stringify(l));
}

export const ajouterFavori = (t: string) => sauver([t, ...(liste ?? []).filter((x) => x !== t)].slice(0, 12));
export const retirerFavori = (t: string) => sauver((liste ?? []).filter((x) => x !== t));

export function useFavoris(): string[] {
  return useSyncExternalStore(
    (f) => { abonnes.add(f); charger(); return () => abonnes.delete(f); },
    () => liste ?? AUCUN,
  );
}
