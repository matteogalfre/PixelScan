import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Scanner, type Fichier, type Raccourci } from '../../modules/scanner';
import { imagesPartagees, importerPdfs, scanner } from '../lib/scan';
import { Attente } from './ui';
import { signaler } from '../lib/erreurs';
import { tr } from '../lib/i18n';

/**
 * Reçoit les fichiers partagés vers PixelScan (PDF → documents, images → recadrage), et les
 * raccourcis de l'icône ou de la tuile (« Scanner », « Carte d'identité ») une fois l'app déverrouillée.
 */
export function Partages({ actif }: { actif: boolean }) {
  const [attente, setAttente] = useState<string | null>(null);
  const enCours = useRef(false);

  const traiter = async (fichiers: Fichier[]) => {
    if (enCours.current || fichiers.length === 0) return;
    enCours.current = true;
    try {
      const pdfs = fichiers.filter((f) => f.mime === 'application/pdf' || /\.pdf$/i.test(f.nom));
      const images = fichiers.filter((f) => f.mime.startsWith('image/'));
      if (pdfs.length) {
        const { dernier } = await importerPdfs(pdfs, undefined, setAttente);
        setAttente(null);
        if (dernier && pdfs.length === 1) router.push({ pathname: '/doc/[id]', params: { id: dernier } });
      }
      if (images.length) await imagesPartagees(images.map((f) => f.uri));
    } catch (e) {
      signaler(e, tr('Ces fichiers ne peuvent pas être ouverts', 'These files cannot be opened'));
    } finally {
      setAttente(null);
      enCours.current = false;
    }
  };

  const raccourci = (t: Raccourci | null) => {
    if (t) scanner('nouveau', undefined, t === 'carte');
  };

  useEffect(() => {
    if (!actif) return;
    raccourci(Scanner.raccourciRecu());
    traiter(Scanner.partageRecu());
    const sub = Scanner.addListener('onPartage', (e) => traiter(e.fichiers));
    // lu (et oublié) sur l'activité, pour ne pas le rejouer au prochain déverrouillage
    const sub2 = Scanner.addListener('onRaccourci', () => raccourci(Scanner.raccourciRecu()));
    return () => { sub.remove(); sub2.remove(); };
  }, [actif]);

  return attente ? <Attente texte={attente} /> : null;
}
