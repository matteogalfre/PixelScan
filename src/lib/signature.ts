import { useSyncExternalStore } from 'react';
import { Scanner } from '../../modules/scanner';

/**
 * Signature dessinée une fois, gardée dans l'app.
 * traits : listes [x0, y0, x1, y1, …] normalisées par la largeur du cadre ; ratio = hauteur / largeur.
 */
export type Signature = { traits: number[][]; ratio: number; epaisseur: number };

const FICHIER = `${Scanner.dossier()}/signature.json`;
let sig: Signature | null | undefined;
const abonnes = new Set<() => void>();

export async function lireSignature(): Promise<Signature | null> {
  if (sig === undefined) {
    const t = await Scanner.lireTexte(FICHIER).catch(() => null);
    try { sig = t ? (JSON.parse(t) as Signature) : null; } catch { sig = null; }
  }
  return sig;
}

export async function enregistrerSignature(s: Signature | null) {
  sig = s;
  abonnes.forEach((f) => f());
  if (s) await Scanner.ecrireTexte(FICHIER, JSON.stringify(s));
  else await Scanner.supprimer(FICHIER);
}

export function useSignature(): Signature | null | undefined {
  return useSyncExternalStore(
    (f) => { abonnes.add(f); lireSignature().then(f); return () => abonnes.delete(f); },
    () => sig,
  );
}

/** Chemin SVG lissé d'un trait (mêmes courbes que le rendu natif). */
export function cheminTrait(pts: number[], echelle: number, ox = 0, oy = 0): string {
  if (pts.length < 2) return '';
  const X = (k: number) => ox + pts[k] * echelle;
  const Y = (k: number) => oy + pts[k + 1] * echelle;
  let d = `M${X(0)} ${Y(0)}`;
  if (pts.length === 2) return `${d} L${X(0) + 0.5} ${Y(0)}`;
  for (let k = 2; k + 1 < pts.length; k += 2) {
    d += ` Q${X(k - 2)} ${Y(k - 2)} ${(X(k - 2) + X(k)) / 2} ${(Y(k - 2) + Y(k)) / 2}`;
  }
  return `${d} L${X(pts.length - 2)} ${Y(pts.length - 2)}`;
}
