import { useState } from 'react';
import { StyleSheet, ToastAndroid, View } from 'react-native';
import type { Doc } from '../lib/docs';
import { enregistrer, partager, QUALITES, type Format, type Qualite } from '../lib/export';
import { Bouton, Feuille, Segment, T } from './ui';
import { tr } from '../lib/i18n';
import { signaler } from '../lib/erreurs';

const AIDE: Record<Qualite, string> = {
  petite: tr('Le plus léger, pour un mail ou une messagerie.', 'Smallest, for email or messaging.'),
  moyenne: tr('Léger et lisible.', 'Light and readable.'),
  normale: tr('Le bon compromis : net et raisonnable.', 'The right balance: sharp and reasonable.'),
  max: tr('Pleine définition, pour imprimer ou archiver.', 'Full resolution, for printing or archiving.'),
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
        ToastAndroid.show(tr(`Enregistré dans ${ou}`, `Saved to ${ou}`), ToastAndroid.LONG);
      }
      onFermer();
    } catch (e) {
      signaler(e, action === 'partager' ? tr('Le partage a échoué', 'Sharing failed') : tr('Enregistrement impossible', 'Could not save'));
    } finally {
      setOccupe(false);
    }
  };

  return (
    <Feuille visible={!!action} onFermer={onFermer} titre={action === 'enregistrer' ? tr('Enregistrer', 'Save') : tr('Partager', 'Share')}>
      <View style={s.corps}>
        <T v="label">{tr('Format', 'Format')}</T>
        <Segment
          options={[{ id: 'pdf', libelle: 'PDF' }, { id: 'image', libelle: tr('Images JPEG', 'JPEG images') }]}
          valeur={format}
          onChange={setFormat}
        />
        <T v="label" style={{ marginTop: 10 }}>{tr('Qualité', 'Quality')}</T>
        <Segment options={QUALITES.map((q) => ({ id: q.id, libelle: q.libelle }))} valeur={qualite} onChange={setQualite} />
        <T v="petit">{AIDE[qualite]}{format === 'pdf' ? tr(' Pages au format A4.', ' A4 pages.') : ''}</T>
        <Bouton
          texte={action === 'enregistrer' ? tr('Enregistrer dans Téléchargements', 'Save to Downloads') : tr('Partager', 'Share')}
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
