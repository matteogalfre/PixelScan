/**
 * « Ouvrir avec PixelScan » : Android donne l'adresse du fichier (content://…), que le routeur
 * prendrait pour un écran (« Unmatched route »). Le fichier est importé par Partages, qui ouvre
 * ensuite le document : ici, on démarre sur l'accueil, ou on reste où on est si l'app est ouverte.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  if (/^(content|file):/i.test(path)) return initial ? '/' : null;
  return path;
}
