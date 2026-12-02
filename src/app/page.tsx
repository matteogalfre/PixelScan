import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Export } from '../components/Export';
import { Attente, DemandeNom, Entete, Feuille, LigneMenu, T, type Icone } from '../components/ui';
import { setBrouillon, type Brouillon } from '../lib/brouillon';
import { dupliquerPage, extrairePage, fichier, nomLibre, nomPris, supprimerPage, tournerPage, useDoc } from '../lib/docs';
import { c, f, r } from '../theme';
import { tr } from '../lib/i18n';
import { signaler } from '../lib/erreurs';
import { ImageZoom } from '../components/ImageZoom';

/** Une page d'un document : retoucher le recadrage, le rendu, la partager ou la supprimer. */
export default function PageEcran() {
  const { doc: docId, page: pageId } = useLocalSearchParams<{ doc: string; page: string }>();
  const doc = useDoc(docId);
  const ins = useSafeAreaInsets();
  const [exporter, setExporter] = useState<'partager' | null>(null);
  const [plus, setPlus] = useState(false);
  const [extraire, setExtraire] = useState(false);
  const [travail, setTravail] = useState(false);
  const occupe = async (f: () => Promise<unknown>) => { setTravail(true); try { await f(); } catch (e) { signaler(e); } finally { setTravail(false); } };
  const index = doc?.pages.findIndex((p) => p.id === pageId) ?? -1;
  const page = doc?.pages[index];

  if (!doc || !page) return <View style={s.plein} />;

  const retoucher = (ecran: '/recadrage' | '/filtres') => {
    const b: Brouillon = {
      mode: 'edition', docId: doc.id, pageId: page.id,
      filtre: page.filtre, luminosite: page.luminosite, contraste: page.contraste,
      pages: [{ id: page.id, source: page.source, largeur: page.largeur, hauteur: page.hauteur, coins: page.coins, detectes: page.coins }],
    };
    setBrouillon(b);
    router.push(ecran);
  };

  const supprimer = () => {
    const derniere = doc.pages.length === 1;
    Alert.alert(
      tr('Supprimer cette page ?', 'Delete this page?'),
      derniere ? tr("C'est la seule page : le document entier sera supprimé.", 'This is the only page: the whole document will be deleted.') : tr(`La page ${index + 1} sera retirée du document.`, `Page ${index + 1} will be removed from the document.`),
      [
        { text: tr('Annuler', 'Cancel'), style: 'cancel' },
        {
          text: tr('Supprimer', 'Delete'), style: 'destructive',
          onPress: async () => { await supprimerPage(doc.id, page.id); if (derniere) router.dismissAll(); else router.back(); },
        },
      ],
    );
  };

  return (
    <View style={s.plein}>
      <Entete titre={`Page ${index + 1}`} sousTitre={doc.nom} onRetour={() => router.back()} />
      <View style={s.scene}>
        <ImageZoom source={page.rendu} cle={page.id} />
      </View>
      <View style={[s.barre, { marginBottom: ins.bottom + 16 }]}>
        <Outil icone="crop-outline" texte={tr('Recadrer', 'Crop')} onPress={() => retoucher('/recadrage')} />
        <Outil icone="color-wand-outline" texte={tr('Rendu', 'Filter')} onPress={() => retoucher('/filtres')} />
        <Outil icone="pencil-outline" texte={tr('Annoter', 'Annotate')} onPress={() => router.push({ pathname: '/annoter', params: { doc: doc.id, page: page.id } })} />
        <Outil icone="refresh-outline" texte={tr('Tourner', 'Rotate')} onPress={() => occupe(() => tournerPage(doc.id, page.id, 1))} />
        <Outil icone="ellipsis-horizontal" texte={tr('Plus', 'More')} onPress={() => setPlus(true)} />
      </View>
      <Export doc={doc} action={exporter} pages={[page.id]} onFermer={() => setExporter(null)} />
      <Feuille visible={plus} onFermer={() => setPlus(false)} titre={`Page ${index + 1}`}>
        <LigneMenu icone="share-social-outline" texte={tr('Partager cette page', 'Share this page')} onPress={() => { setPlus(false); setTimeout(() => setExporter('partager'), 250); }} />
        <LigneMenu icone="copy-outline" texte={tr('Dupliquer', 'Duplicate')} detail={tr('Une copie juste après', 'A copy right after it')} onPress={() => { setPlus(false); occupe(() => dupliquerPage(doc.id, page.id)); }} />
        {doc.pages.length > 1 && (
          <LigneMenu
            icone="exit-outline"
            texte={tr('Extraire en document', 'Extract as document')}
            detail={tr('La page devient un document à part', 'The page becomes a separate document')}
            onPress={() => { setPlus(false); setTimeout(() => setExtraire(true), 250); }}
          />
        )}
        <LigneMenu icone="trash-outline" texte={tr('Supprimer', 'Delete')} onPress={() => { setPlus(false); supprimer(); }} danger />
      </Feuille>
      <DemandeNom
        visible={extraire}
        titre={tr('Nom du nouveau document', 'Name of the new document')}
        initial={nomLibre(`${doc.nom} - ${tr('page', 'page')} ${index + 1}`)}
        verifier={(n) => (nomPris(n) ? tr('Un document porte déjà ce nom', 'A document already has this name') : null)}
        onFermer={() => setExtraire(false)}
        onValider={(nom) => {
          setExtraire(false);
          occupe(async () => {
            const id = await extrairePage(doc.id, page.id, nom);
            if (id) router.replace({ pathname: '/doc/[id]', params: { id } });
          });
        }}
      />
      {travail && <Attente />}
    </View>
  );
}

function Outil({ icone, texte, onPress, danger }: { icone: Icone; texte: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.outil, pressed && { backgroundColor: c.surface2 }]}>
      <Ionicons name={icone} size={23} color={danger ? c.danger : c.texte} />
      <T style={[s.outilTexte, danger && { color: c.danger }]}>{texte}</T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  plein: { flex: 1, backgroundColor: c.fond },
  scene: { flex: 1, padding: 16 },
  barre: { flexDirection: 'row', marginHorizontal: 16, backgroundColor: c.surface, borderRadius: r.grand, padding: 6, borderWidth: 1, borderColor: c.ligne },
  outil: { flex: 1, alignItems: 'center', gap: 5, paddingVertical: 10, borderRadius: r.moyen + 4 },
  outilTexte: { fontFamily: f.moyen, fontSize: 12.5 },
});
