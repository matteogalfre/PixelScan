import { useSyncExternalStore } from 'react';
import type { Coins, Filtre } from '../../modules/scanner';

/** Page en cours de scan ou de retouche, pas encore enregistrée. */
export type PageBrouillon = {
  id: string;
  source: string;
  largeur: number;
  hauteur: number;
  coins: Coins | null;
  detectes: Coins | null; // ce que la détection avait trouvé (pour « Recadrage auto »)
};

/**
 * nouveau : un document à créer ; ajout : pages ajoutées à docId ;
 * edition : une page existante (pageId) de docId à retoucher.
 */
export type Brouillon = {
  mode: 'nouveau' | 'ajout' | 'edition';
  docId?: string;
  pageId?: string;
  pages: PageBrouillon[];
  filtre: Filtre;
  luminosite: number;
  contraste: number;
  /** Mode carte : recto + verso réunis sur une page A4. */
  carte?: boolean;
};

const vide: Brouillon = { mode: 'nouveau', pages: [], filtre: 'auto', luminosite: 0, contraste: 0, carte: false };
let etat: Brouillon = vide;
const abonnes = new Set<() => void>();

export const getBrouillon = () => etat;

export function setBrouillon(f: Brouillon | ((b: Brouillon) => Brouillon)) {
  etat = typeof f === 'function' ? f(etat) : f;
  abonnes.forEach((a) => a());
}

export function nouveauBrouillon(mode: Brouillon['mode'], docId?: string) {
  setBrouillon({ ...vide, mode, docId });
}

export function useBrouillon(): Brouillon {
  return useSyncExternalStore(
    (f) => { abonnes.add(f); return () => abonnes.delete(f); },
    () => etat,
  );
}

export const COINS_PLEINS: Coins = [0, 0, 1, 0, 1, 1, 0, 1];

/** Remet des coins normalisés dans l'ordre haut-gauche, haut-droit, bas-droit, bas-gauche. */
export function ordonner(c: Coins): Coins {
  const p = [0, 1, 2, 3].map((i) => ({ x: c[i * 2], y: c[i * 2 + 1] }));
  const min = (f: (q: { x: number; y: number }) => number) => p.reduce((a, b) => (f(b) < f(a) ? b : a));
  const max = (f: (q: { x: number; y: number }) => number) => p.reduce((a, b) => (f(b) > f(a) ? b : a));
  const hg = min((q) => q.x + q.y);
  const bd = max((q) => q.x + q.y);
  const hd = min((q) => q.y - q.x);
  const bg = max((q) => q.y - q.x);
  return [hg.x, hg.y, hd.x, hd.y, bd.x, bd.y, bg.x, bg.y];
}

/** Coins après une rotation de l'image de 90° (horaire si sens > 0). */
export function tournerCoins(c: Coins, sens: 1 | -1): Coins {
  const r = [...c] as number[];
  for (let i = 0; i < 4; i++) {
    const x = c[i * 2], y = c[i * 2 + 1];
    r[i * 2] = sens > 0 ? 1 - y : y;
    r[i * 2 + 1] = sens > 0 ? x : 1 - x;
  }
  return ordonner(r as Coins);
}
