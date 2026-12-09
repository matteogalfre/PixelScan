import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { annoncer } from '../components/Bandeau';
import { Bouton, Entete, Feuille, LigneMenu, Rond, T } from '../components/ui';
import { DUREE_CORBEILLE, fichier, nbPages, restaurer, useCorbeille, viderCorbeille, type Doc } from '../lib/docs';
import { pl, tr } from '../lib/i18n';
import { c, f, r } from '../theme';

const JOUR = 24 * 3600 * 1000;

/** Documents supprimés : gardés 30 jours, à remettre ou à effacer pour de bon. */
export default function Corbeille() {
  const ins = useSafeAreaInsets();
  const jetes = useCorbeille();
  const [menu, setMenu] = useState<Doc | null>(null);

  const restant = (d: Doc) => Math.max(1, Math.ceil((d.supprime! + DUREE_CORBEILLE - Date.now()) / JOUR));

  const remettre = async (d: Doc) => {
    setMenu(null);
    await restaurer([d.id]);
    annoncer(tr(`« ${d.nom} » est de retour dans vos documents`, `“${d.nom}” is back in your documents`));
  };

  const effacer = (ids: string[] | undefined, texte: string) => {
    setMenu(null);
    Alert.alert(texte, tr('Ils ne pourront plus être récupérés.', 'They cannot be recovered.'), [
      { text: tr('Annuler', 'Cancel'), style: 'cancel' },
      { text: tr('Effacer', 'Erase'), style: 'destructive', onPress: () => viderCorbeille(ids) },
    ]);
  };

  return (
    <View style={s.plein}>
      <Entete
        titre={tr('Corbeille', 'Bin')}
        sousTitre={tr('Effacés pour de bon après 30 jours', 'Erased for good after 30 days')}
        onRetour={() => router.back()}
      >
        {jetes.length > 0 && (
          <Rond
            nom="trash-outline"
            variante="plein"
            couleur={c.danger}
            libelle={tr('Vider la corbeille', 'Empty the bin')}
            onPress={() => effacer(undefined, tr(`Vider la corbeille (${jetes.length}) ?`, `Empty the bin (${jetes.length})?`))}
          />
        )}
      </Entete>
      <FlatList
        data={jetes}
        keyExtractor={(d) => d.id}
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: ins.bottom + 30 }}
        ListEmptyComponent={
          <View style={s.vide}>
            <Ionicons name="trash-outline" size={42} color={c.pale} />
            <T v="petit" style={{ textAlign: 'center' }}>{tr('La corbeille est vide.', 'The bin is empty.')}</T>
          </View>
        }
        renderItem={({ item }) => {
          const j = restant(item);
          return (
            <Pressable onPress={() => setMenu(item)} style={({ pressed }) => [s.ligne, pressed && { opacity: 0.8 }]}>
              <Image source={fichier(item.pages[0]?.miniature ?? '')} style={s.mini} contentFit="cover" recyclingKey={item.id} />
              <View style={{ flex: 1, gap: 3 }}>
                <T style={{ fontFamily: f.demi }} numberOfLines={1}>{item.nom}</T>
                <T v="petit">{nbPages(item.pages.length)} · {tr(`encore ${j} ${pl(j, 'jour', 'jours')}`, `${j} ${pl(j, 'day', 'days')} left`)}</T>
              </View>
              <Bouton texte={tr('Remettre', 'Restore')} variante="secondaire" compact onPress={() => remettre(item)} />
            </Pressable>
          );
        }}
      />

      <Feuille visible={!!menu} onFermer={() => setMenu(null)} titre={menu?.nom}>
        <LigneMenu icone="arrow-undo-outline" texte={tr('Remettre dans les documents', 'Restore to documents')} onPress={() => menu && remettre(menu)} />
        <LigneMenu
          icone="trash-outline"
          danger
          texte={tr('Effacer pour de bon', 'Erase for good')}
          onPress={() => menu && effacer([menu.id], tr(`Effacer « ${menu.nom} » ?`, `Erase “${menu.nom}”?`))}
        />
      </Feuille>
    </View>
  );
}

const s = StyleSheet.create({
  plein: { flex: 1, backgroundColor: c.fond },
  ligne: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: c.surface, borderRadius: r.moyen, padding: 10, borderWidth: 1, borderColor: c.ligne },
  mini: { width: 48, height: 64, borderRadius: 8, backgroundColor: c.surface2 },
  vide: { alignItems: 'center', gap: 12, marginTop: 80 },
});
