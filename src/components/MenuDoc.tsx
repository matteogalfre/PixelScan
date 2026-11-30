import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { dateCourte, fichier, nbPages, renommer, supprimerDoc, type Doc } from '../lib/docs';
import { c, r } from '../theme';
import { Export } from './Export';
import { DemandeNom, Feuille, LigneMenu, T } from './ui';

/** Menu « ⋯ » d'un document : Renommer, Partager, Enregistrer, Supprimer. */
export function MenuDoc({ doc, onFermer, apresSuppression }: {
  doc: Doc | undefined; onFermer: () => void; apresSuppression?: () => void;
}) {
  const [nommer, setNommer] = useState(false);
  const [exporter, setExporter] = useState<'partager' | 'enregistrer' | null>(null);
  const [cible, setCible] = useState<Doc | undefined>(undefined);
  const d = doc ?? cible;

  const ouvrir = (f: () => void) => { setCible(doc); onFermer(); setTimeout(f, 250); };

  const supprimer = () => {
    if (!doc) return;
    onFermer();
    Alert.alert('Supprimer ce document ?', `« ${doc.nom} » et ses ${nbPages(doc.pages.length)} seront effacés de l'app.`, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: async () => { await supprimerDoc(doc.id); apresSuppression?.(); } },
    ]);
  };

  return (
    <>
      <Feuille visible={!!doc} onFermer={onFermer}>
        {d && (
          <View style={s.tete}>
            <Image source={fichier(d.pages[0]?.miniature ?? '')} style={s.mini} contentFit="cover" />
            <View style={{ flex: 1, gap: 4 }}>
              <T v="sous" numberOfLines={2}>{d.nom}</T>
              <T v="petit">{dateCourte(d.cree)} · {nbPages(d.pages.length)}</T>
            </View>
          </View>
        )}
        <LigneMenu icone="pencil-outline" texte="Renommer" onPress={() => ouvrir(() => setNommer(true))} />
        <LigneMenu icone="share-social-outline" texte="Partager" onPress={() => ouvrir(() => setExporter('partager'))} />
        <LigneMenu icone="download-outline" texte="Enregistrer" detail="Dans Téléchargements/PixelScan" onPress={() => ouvrir(() => setExporter('enregistrer'))} />
        <LigneMenu icone="trash-outline" texte="Supprimer" onPress={supprimer} danger />
      </Feuille>
      <DemandeNom
        visible={nommer}
        titre="Renommer"
        initial={cible?.nom ?? ''}
        onFermer={() => setNommer(false)}
        onValider={async (nom) => { if (cible) await renommer(cible.id, nom); setNommer(false); }}
      />
      <Export doc={cible} action={exporter} onFermer={() => setExporter(null)} />
    </>
  );
}

export const ouvrirDoc = (id: string) => router.push({ pathname: '/doc/[id]', params: { id } });

const s = StyleSheet.create({
  tete: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 24, paddingBottom: 16, marginBottom: 6, borderBottomWidth: 1, borderBottomColor: c.ligne },
  mini: { width: 54, height: 72, borderRadius: r.petit / 1.5, backgroundColor: c.surface2 },
});
