import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Export } from '../../components/Export';
import { MenuDoc } from '../../components/MenuDoc';
import { Attente, Bouton, DemandeNom, Entete, Feuille, LigneMenu, Rond, T } from '../../components/ui';
import { dateCourte, fichier, nbPages, renommer, useDoc, type Page } from '../../lib/docs';
import { depuisGalerie, depuisPdf, scanner } from '../../lib/scan';
import { c, f, r } from '../../theme';

type Case = Page | { id: '__ajout' };

export default function Document() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const doc = useDoc(id);
  const ins = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [menu, setMenu] = useState(false);
  const [exporter, setExporter] = useState<'partager' | 'enregistrer' | null>(null);
  const [nommer, setNommer] = useState(false);
  const [source, setSource] = useState(false);
  const [attente, setAttente] = useState<string | null>(null);

  if (!doc) return <View style={s.plein} />;

  const larg = (width - 20 * 2 - 14) / 2;
  const cases: Case[] = [...doc.pages, { id: '__ajout' }];

  return (
    <View style={s.plein}>
      <Entete titre={doc.nom} sousTitre={`${nbPages(doc.pages.length)} · ${dateCourte(doc.cree)}`} onRetour={() => router.back()} onTitre={() => setNommer(true)}>
        {doc.pages.length > 1 && <Rond nom="swap-vertical" variante="plein" onPress={() => router.push({ pathname: '/reorganiser', params: { id: doc.id } })} />}
        <Rond nom="download-outline" variante="plein" onPress={() => setExporter('enregistrer')} />
        <Rond nom="ellipsis-horizontal" variante="plein" onPress={() => setMenu(true)} />
      </Entete>

      <FlatList
        data={cases}
        numColumns={2}
        keyExtractor={(p) => p.id}
        columnWrapperStyle={{ gap: 14 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, gap: 14, paddingBottom: 130 + ins.bottom }}
        renderItem={({ item, index }) =>
          item.id === '__ajout' ? (
            <Pressable onPress={() => setSource(true)} style={({ pressed }) => [s.ajout, { width: larg, height: larg * 1.35 }, pressed && { opacity: 0.7 }]}>
              <View style={s.ajoutRond}><Ionicons name="add" size={28} color={c.texte} /></View>
              <T v="petit" style={{ textAlign: 'center', color: c.doux }}>Ajouter des pages</T>
            </Pressable>
          ) : (
            <Pressable
              onPress={() => router.push({ pathname: '/page', params: { doc: doc.id, page: item.id } })}
              style={({ pressed }) => [s.case, { width: larg, height: larg * 1.35 }, pressed && { opacity: 0.8, transform: [{ scale: 0.98 }] }]}
            >
              <Image source={fichier((item as Page).miniature)} style={StyleSheet.absoluteFill} contentFit="contain" transition={120} />
              <View style={s.numero}><T style={s.numeroTexte}>{index + 1}</T></View>
            </Pressable>
          )
        }
      />

      <LinearGradient colors={['rgba(11,12,16,0)', c.fond]} style={[s.dock, { paddingBottom: ins.bottom + 16 }]} pointerEvents="box-none">
        <Bouton texte="Ajouter" icone="add" variante="secondaire" onPress={() => setSource(true)} style={{ flex: 1 }} />
        <Bouton texte="Partager" icone="share-social-outline" onPress={() => setExporter('partager')} style={{ flex: 1.4 }} />
      </LinearGradient>

      <Feuille visible={source} onFermer={() => setSource(false)} titre="Ajouter des pages">
        <LigneMenu icone="scan-outline" texte="Scanner" detail="Avec l'appareil photo" onPress={() => { setSource(false); scanner('ajout', doc.id); }} />
        <LigneMenu
          icone="images-outline"
          texte="Importer"
          detail="Depuis la galerie"
          onPress={async () => { setSource(false); if (await depuisGalerie('ajout', doc.id)) router.push('/recadrage'); }}
        />
        <LigneMenu
          icone="document-outline"
          texte="Fichier PDF"
          detail="Ajoute toutes ses pages à la fin"
          onPress={async () => { setSource(false); try { await depuisPdf(doc.id, setAttente); } finally { setAttente(null); } }}
        />
      </Feuille>

      <MenuDoc doc={menu ? doc : undefined} onFermer={() => setMenu(false)} apresSuppression={() => router.back()} />
      <Export doc={doc} action={exporter} onFermer={() => setExporter(null)} />
      <DemandeNom
        visible={nommer}
        titre="Renommer"
        initial={doc.nom}
        onFermer={() => setNommer(false)}
        onValider={async (nom) => { await renommer(doc.id, nom); setNommer(false); }}
      />
      {attente && <Attente texte={attente} />}
    </View>
  );
}

const s = StyleSheet.create({
  plein: { flex: 1, backgroundColor: c.fond },
  case: { backgroundColor: c.surface2, borderRadius: r.moyen, overflow: 'hidden', borderWidth: 1, borderColor: c.ligne },
  numero: { position: 'absolute', left: 8, bottom: 8, minWidth: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(11,12,16,0.8)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  numeroTexte: { fontFamily: f.demi, fontSize: 13 },
  ajout: { borderRadius: r.moyen, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.pale, alignItems: 'center', justifyContent: 'center', gap: 10 },
  ajoutRond: { width: 52, height: 52, borderRadius: 26, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' },
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 40, paddingHorizontal: 20, flexDirection: 'row', gap: 12 },
});
