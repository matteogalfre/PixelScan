import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Export } from '../../components/Export';
import { GrillePages } from '../../components/GrillePages';
import { MenuDoc } from '../../components/MenuDoc';
import { Attente, Bouton, DemandeNom, Entete, Feuille, LigneMenu, Rond, T } from '../../components/ui';
import { dateCourte, majDoc, nbPages, nomPris, renommer, useDoc } from '../../lib/docs';
import { depuisGalerie, depuisPdf, scanner } from '../../lib/scan';
import { c, f, r } from '../../theme';


export default function Document() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const doc = useDoc(id);
  const ins = useSafeAreaInsets();
  const [menu, setMenu] = useState(false);
  const [exporter, setExporter] = useState<'partager' | 'enregistrer' | null>(null);
  const [nommer, setNommer] = useState(false);
  const [source, setSource] = useState(false);
  const [attente, setAttente] = useState<string | null>(null);

  if (!doc) return <View style={s.plein} />;


  return (
    <View style={s.plein}>
      <Entete titre={doc.nom} sousTitre={`${nbPages(doc.pages.length)} · ${dateCourte(doc.cree)}`} onRetour={() => router.back()} onTitre={() => setNommer(true)}>
        <Rond nom="download-outline" variante="plein" onPress={() => setExporter('enregistrer')} />
        <Rond nom="ellipsis-horizontal" variante="plein" onPress={() => setMenu(true)} />
      </Entete>

      <GrillePages
        pages={doc.pages}
        basDePage={130 + ins.bottom}
        onOuvrir={(p) => router.push({ pathname: '/page', params: { doc: doc.id, page: p.id } })}
        onAjouter={() => setSource(true)}
        onReordonner={(ordre) => majDoc(doc.id, (d) => ({ ...d, pages: ordre }))}
      />

      <LinearGradient colors={['rgba(11,12,16,0)', c.fond]} style={[s.dock, { paddingBottom: ins.bottom + 16 }]} pointerEvents="box-none">
        <Bouton texte="Annoter" icone="pencil-outline" variante="secondaire" onPress={() => router.push({ pathname: '/annoter', params: { doc: doc.id, page: doc.pages[doc.pages.length - 1].id } })} style={{ flex: 1 }} />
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

      <MenuDoc
        doc={menu ? doc : undefined}
        onFermer={() => setMenu(false)}
        apresSuppression={() => router.back()}
        apresFusion={(versId) => router.replace({ pathname: '/doc/[id]', params: { id: versId } })}
      />
      <Export doc={doc} action={exporter} onFermer={() => setExporter(null)} />
      <DemandeNom
        visible={nommer}
        titre="Renommer"
        initial={doc.nom}
        verifier={(n) => (nomPris(n, doc.id) ? "Un document porte déjà ce nom" : null)}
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
