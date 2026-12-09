import { useSyncExternalStore } from 'react';
import { Scanner } from '../../modules/scanner';

/** Comment l'app se verrouille. */
export type Verrou = 'aucun' | 'appareil' | 'code';

export type Reglages = {
  /** aucun ; appareil = empreinte ou code du téléphone ; code = code propre à PixelScan */
  verrou: Verrou;
  /** Code PixelScan : seule son empreinte (avec un sel) est gardée, jamais le code. */
  code?: { sel: string; empreinte: string; longueur: number };
  /** Avec un code PixelScan, l'empreinte digitale déverrouille aussi. */
  biometrieAvecCode: boolean;
  /** Temps en arrière-plan avant de redemander le déverrouillage (ms). 0 = tout de suite. */
  delaiVerrou: number;
  /** Prise de vue automatique quand la feuille ne bouge plus. */
  captureAuto: boolean;
  /** Dernier destinataire saisi pour le filigrane anti-fraude (« agence X, dossier location »). */
  filigrane?: string;
  /** Date de la dernière sauvegarde (ms). */
  derniereSauvegarde?: number;
  /** Codes faux d'affilée, et date jusqu'à laquelle le pavé est bloqué. */
  essais?: { echecs: number; jusqua: number };
};

const DEFAUT: Reglages = { verrou: 'appareil', biometrieAvecCode: true, delaiVerrou: 30_000, captureAuto: false };
const FICHIER = `${Scanner.dossier()}/reglages.json`;

let courant: Reglages = DEFAUT;
let charge = false;
const abonnes = new Set<() => void>();
const notifier = () => abonnes.forEach((f) => f());

export async function chargerReglages(): Promise<Reglages> {
  if (!charge) {
    const t = await Scanner.lireTexte(FICHIER).catch(() => null);
    try { courant = t ? { ...DEFAUT, ...(JSON.parse(t) as Partial<Reglages>) } : DEFAUT; } catch { courant = DEFAUT; }
    charge = true;
    notifier();
  }
  return courant;
}

export const reglages = () => courant;

export async function majReglages(m: Partial<Reglages>) {
  courant = { ...courant, ...m };
  notifier();
  await Scanner.ecrireTexte(FICHIER, JSON.stringify(courant));
}

export function useReglages(): Reglages {
  return useSyncExternalStore((f) => { abonnes.add(f); return () => abonnes.delete(f); }, () => courant);
}

/** Enregistre un nouveau code PixelScan et passe le verrou sur ce code. */
export async function definirCode(code: string) {
  const sel = await Scanner.aleatoire(16);
  const empreinte = await Scanner.hacher(sel + code);
  await majReglages({ verrou: 'code', code: { sel, empreinte, longueur: code.length }, essais: undefined });
}

/** Essais libres avant la première attente, puis 30 s, 1 min, 2 min… jusqu'à 15 min. */
const ESSAIS_LIBRES = 5;
const attentePour = (echecs: number) =>
  echecs < ESSAIS_LIBRES ? 0 : Math.min(15 * 60_000, 30_000 * 2 ** (echecs - ESSAIS_LIBRES));

/** Date jusqu'à laquelle aucun code n'est accepté (0 si le pavé est libre). */
export const bloqueJusqua = () => {
  const j = courant.essais?.jusqua ?? 0;
  return j > Date.now() ? j : 0;
};

/** Le téléphone a été déverrouillé autrement (empreinte) : on repart de zéro. */
export async function remettreEssais() {
  if (courant.essais) await majReglages({ essais: undefined });
}

/** Vérifie un code. Après 5 erreurs, chaque nouvel essai raté allonge l'attente (gardée même si l'app redémarre). */
export async function verifierCode(code: string): Promise<boolean> {
  const c = courant.code;
  if (!c || bloqueJusqua()) return false;
  if ((await Scanner.hacher(c.sel + code)) === c.empreinte) {
    await remettreEssais();
    return true;
  }
  const echecs = (courant.essais?.echecs ?? 0) + 1;
  const attente = attentePour(echecs);
  await majReglages({ essais: { echecs, jusqua: attente ? Date.now() + attente : 0 } });
  return false;
}

/**
 * L'app ouvre elle-même une autre fenêtre (sélecteur de fichiers, partage, navigateur…) :
 * au retour, on ne redemande pas le déverrouillage, sauf après une très longue absence.
 */
let sortie = 0;
export const sortieVolontaire = () => { sortie = Date.now(); };
export const retourPrevu = () => sortie > 0 && Date.now() - sortie < 10 * 60_000;
export function retourDeSortie() {
  const ok = retourPrevu();
  sortie = 0;
  return ok;
}

export const DEPOT = 'https://github.com/matteogalfre/PixelScan';
