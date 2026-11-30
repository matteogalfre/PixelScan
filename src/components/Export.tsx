import { useState } from 'react';
import { StyleSheet, ToastAndroid, View } from 'react-native';
import type { Doc } from '../lib/docs';
import { enregistrer, partager, QUALITES, type Format, type Qualite } from '../lib/export';
import { Bouton, Feuille, Segment, T } from './ui';

const AIDE: Record<Qualite, string> = {
  petite: 'Le plus léger, pour un mail ou une messagerie.',
  moyenne: 'Léger et lisible.',
  normale: 'Le bon compromis : net et raisonnable.',
  max: 'Pleine définition, pour imprimer ou archiver.',
};

/** Format, qualité, puis Partager ou Enregistrer. */
export function Export({ doc, action, onFermer, pages }: {
  doc: Doc | undefined; action: 'partager' | 'enregistrer' | null; onFermer: () => void; pages?: string[];
}) {
  const [format, setFormat] = useState<Format>('pdf');
  const [qualite, setQualite] = useState<Qualite>('normale');
  const [occupe, setOccupe] = useState(false);

  const lancer = async () => {
    if (!doc || !action) return;
    setOccupe(true);
    try {
      if (action === 'partager') {
        await partager(doc, format, qualite, pages);
      } else {
        const ou = await enregistrer(doc, format, qualite, pages);
        ToastAndroid.show(`Enregistré dans ${ou}`, ToastAndroid.LONG);
      }
      onFermer();
    } catch (e) {
      ToastAndroid.show(`Échec : ${(e as Error).message}`, ToastAndroid.LONG);
    } finally {
      setOccupe(false);
    }
  };

  return (
    <Feuille visible={!!action} onFermer={onFermer} titre={action === 'enregistrer' ? 'Enregistrer' : 'Partager'}>
      <View style={s.corps}>
        <T v="label">Format</T>
        <Segment
          options={[{ id: 'pdf', libelle: 'PDF' }, { id: 'image', libelle: 'Images JPEG' }]}
          valeur={format}
          onChange={setFormat}
        />
        <T v="label" style={{ marginTop: 10 }}>Qualité</T>
        <Segment options={QUALITES.map((q) => ({ id: q.id, libelle: q.libelle }))} valeur={qualite} onChange={setQualite} />
        <T v="petit">{AIDE[qualite]}{format === 'pdf' ? ' Pages au format A4.' : ''}</T>
        <Bouton
          texte={action === 'enregistrer' ? 'Enregistrer dans Téléchargements' : 'Partager'}
          icone={action === 'enregistrer' ? 'download-outline' : 'share-social-outline'}
          onPress={lancer}
          occupe={occupe}
          style={{ marginTop: 12 }}
        />
      </View>
    </Feuille>
  );
}

const s = StyleSheet.create({
  corps: { paddingHorizontal: 20, gap: 10 },
});
