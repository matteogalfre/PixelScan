import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MenuDoc, ouvrirDoc } from '../components/MenuDoc';
import { Attente, DemandeNom, Feuille, LigneMenu, Rond, T } from '../components/ui';
import { creerDossier, dateCourte, fichier, renommerDossier, useDocs, useDossiers, type Doc } from '../lib/docs';
import { depuisGalerie, depuisPdf, scanner } from '../lib/scan';
import { c, degradeAccent, f, r } from '../theme';

const TRIS = [
  { id: 'recent', libelle: 'Récents' },
  { id: 'ancien', libelle: 'Anciens' },
  { id: 'nom', libelle: 'Nom' },
] as const;
type Tri = (typeof TRIS)[number]['id'];

export default function Accueil() {
  const ins = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const docs = useDocs();
  const [recherche, setRecherche] = useState('');
  const [tri, setTri] = useState<Tri>('recent');
  const [choixTri, setChoixTri] = useState(false);
  const [menu, setMenu] = useState<Doc | undefined>();
  const [importer, setImporter] = useState(false);
  const [attente, setAttente] = useState<string | null>(null);
  const dossiers = useDossiers();
  const [dossier, setDossier] = useState<string | null>(null);
  const [gererDossier, setGererDossier] = useState<string | null>(null);
  const [renommerDossierNom, setRenommerDossierNom] = useState<string | null>(null);
  const [nouveauDossier, setNouveauDossier] = useState(false);

  const importerPdf = async () => {
    setImporter(false);
    try {
      const id = await depuisPdf(undefined, setAttente);
      if (id) ouvrirDoc(id);
    } finally {
      setAttente(null);
    }
  };

  const liste = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    const dansDossier = dossier ? docs.filter((d) => d.dossier === dossier) : docs;
    const l = q ? dansDossier.filter((d) => d.nom.toLowerCase().includes(q)) : [...dansDossier];
    if (tri === 'recent') l.sort((a, b) => b.cree - a.cree);
    else if (tri === 'ancien') l.sort((a, b) => a.cree - b.cree);
    else l.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    return l;
  }, [docs, recherche, tri, dossier]);

  const larg = (width - 20 * 2 - 14) / 2;
  const pages = docs.reduce((n, d) => n + d.pages.length, 0);

  return (
    <View style={[s.plein, { paddingTop: ins.top }]}>
      <FlatList
        data={liste}
        keyExtractor={(d) => d.id}
        numColumns={2}
        columnWrapperStyle={{ gap: 14, paddingHorizontal: 20 }}
        contentContainerStyle={{ gap: 22, paddingBottom: 150 + ins.bottom }}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={s.tete}>
            <View style={s.marque}>
              <Image source={require('../../assets/icon.png')} style={s.logo} />
              <T v="label" style={{ color: c.texte, letterSpacing: 1.6 }}>PixelScan</T>
            </View>
            <T v="titre">Documents</T>
            <T v="petit" style={{ marginTop: 2 }}>
              {docs.length === 0 ? 'Rien de scanné pour l’instant' : `${docs.length} document${docs.length > 1 ? 's' : ''} · ${pages} page${pages > 1 ? 's' : ''}`}
            </T>
            {docs.length > 0 && (
              <View style={s.outils}>
                <View style={s.recherche}>
                  <Ionicons name="search" size={19} color={c.doux} />
                  <TextInput
                    value={recherche}
                    onChangeText={setRecherche}
                    placeholder="Rechercher"
                    placeholderTextColor={c.pale}
                    selectionColor={c.accent}
                    cursorColor={c.accent}
                    style={s.champ}
                  />
                  {recherche.length > 0 && <Rond nom="close-circle" taille={18} couleur={c.pale} onPress={() => setRecherche('')} style={{ width: 34, height: 34 }} />}
                </View>
                <Pressable style={s.puce} onPress={() => setChoixTri(true)}>
                  <Ionicons name="swap-vertical" size={16} color={c.texte} />
                  <T style={s.puceTexte}>{TRIS.find((t) => t.id === tri)!.libelle}</T>
                </Pressable>
              </View>
            )}
            {docs.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.dossiers} style={{ marginHorizontal: -20 }}>
                <Pressable onPress={() => setDossier(null)} style={[s.dossier, !dossier && s.dossierActif]}>
                  <T style={[s.dossierTexte, !dossier && { color: c.fond }]}>Tous</T>
                </Pressable>
                {dossiers.map((nom) => {
                  const actif = dossier === nom;
                  const n = docs.filter((d) => d.dossier === nom).length;
                  return (
                    <Pressable key={nom} onPress={() => setDossier(actif ? null : nom)} onLongPress={() => setGererDossier(nom)} style={[s.dossier, actif && s.dossierActif]}>
                      <Ionicons name={actif ? 'folder-open' : 'folder-outline'} size={15} color={actif ? c.fond : c.doux} />
                      <T style={[s.dossierTexte, actif && { color: c.fond }]}>{nom}</T>
                      <T style={[s.dossierNombre, actif && { color: c.fond }]}>{n}</T>
                    </Pressable>
                  );
                })}
                <Pressable onPress={() => setNouveauDossier(true)} style={[s.dossier, { borderStyle: 'dashed' }]} accessibilityLabel="Nouveau dossier">
                  <Ionicons name="add" size={17} color={c.doux} />
                  {dossiers.length === 0 && <T style={s.dossierTexte}>Dossier</T>}
                </Pressable>
              </ScrollView>
            )}
          </View>
        }
        ListEmptyComponent={
          docs.length === 0 ? (
            <View style={s.vide}>
              <View style={s.videHalo}>
                <Image source={require('../../assets/icon.png')} style={s.videLogo} />
              </View>
              <T v="sous" style={{ textAlign: 'center' }}>Votre premier scan</T>
              <T v="petit" style={{ textAlign: 'center', fontSize: 15, lineHeight: 22 }}>
                Posez une feuille sur une surface sombre,{'\n'}PixelScan la détecte et la prend tout seul.
              </T>
            </View>
          ) : (
            <T v="petit" style={{ textAlign: 'center', marginTop: 40 }}>{dossier && !recherche ? `Le dossier « ${dossier} » est vide.\nRangez-y un document avec ⋯ → Ranger dans un dossier.` : 'Aucun document ne correspond.'}</T>
          )
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => ouvrirDoc(item.id)} style={({ pressed }) => [{ width: larg }, pressed && { opacity: 0.75, transform: [{ scale: 0.98 }] }]}>
            <View style={[s.carte, { height: larg * 1.3 }]}>
              <Image source={fichier(item.pages[0]?.miniature ?? '')} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={item.id} transition={150} />
              {item.pages.length > 1 && (
                <View style={s.badge}>
                  <Ionicons name="copy-outline" size={12} color={c.texte} />
                  <T style={s.badgeTexte}>{item.pages.length}</T>
                </View>
              )}
              <Rond nom="ellipsis-horizontal" taille={18} variante="verre" onPress={() => setMenu(item)} style={s.plus} />
            </View>
            <T style={s.nom} numberOfLines={1}>{item.nom}</T>
            <T v="petit">{dateCourte(item.cree)}</T>
          </Pressable>
        )}
      />

      <LinearGradient colors={['rgba(11,12,16,0)', c.fond]} style={[s.dock, { paddingBottom: ins.bottom + 16 }]} pointerEvents="box-none">
        <Pressable onPress={() => setImporter(true)} style={({ pressed }) => [s.galerie, pressed && { opacity: 0.7 }]}>
          <Ionicons name="download-outline" size={24} color={c.texte} />
        </Pressable>
        <Pressable onPress={() => scanner('nouveau')} style={({ pressed }) => [s.scanner, pressed && { transform: [{ scale: 0.97 }] }]}>
          <LinearGradient colors={degradeAccent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.scannerFond}>
            <Ionicons name="scan" size={26} color={c.texte} />
            <T style={s.scannerTexte}>Scanner</T>
          </LinearGradient>
        </Pressable>
      </LinearGradient>

      <Feuille visible={choixTri} onFermer={() => setChoixTri(false)} titre="Trier par">
        {TRIS.map((t) => (
          <LigneMenu
            key={t.id}
            icone={t.id === tri ? 'checkmark-circle' : 'ellipse-outline'}
            texte={{ recent: 'Les plus récents', ancien: 'Les plus anciens', nom: 'Nom (A → Z)' }[t.id]}
            onPress={() => { setTri(t.id); setChoixTri(false); }}
          />
        ))}
      </Feuille>

      <Feuille visible={importer} onFermer={() => setImporter(false)} titre="Importer">
        <LigneMenu
          icone="images-outline"
          texte="Photos"
          detail="Depuis la galerie, recadrées comme un scan"
          onPress={async () => { setImporter(false); if (await depuisGalerie('nouveau')) router.push('/recadrage'); }}
        />
        <LigneMenu icone="document-outline" texte="Fichier PDF" detail="Chaque page devient une page du document" onPress={importerPdf} />
        <LigneMenu icone="card-outline" texte="Carte d'identité" detail="Recto et verso sur une seule page A4" onPress={() => { setImporter(false); scanner('nouveau', undefined, true); }} />
      </Feuille>

      <MenuDoc doc={menu} onFermer={() => setMenu(undefined)} apresFusion={(id) => ouvrirDoc(id)} />

      <Feuille visible={!!gererDossier} onFermer={() => setGererDossier(null)} titre={gererDossier ?? ''}>
        <LigneMenu icone="pencil-outline" texte="Renommer le dossier" onPress={() => { const n = gererDossier; setGererDossier(null); setTimeout(() => setRenommerDossierNom(n), 250); }} />
        <LigneMenu
          icone="trash-outline"
          texte="Supprimer le dossier"
          detail="Ses documents restent, sans dossier"
          danger
          onPress={async () => { const n = gererDossier!; setGererDossier(null); if (dossier === n) setDossier(null); await renommerDossier(n, undefined); }}
        />
      </Feuille>
      <DemandeNom
        visible={!!renommerDossierNom}
        titre="Renommer le dossier"
        initial={renommerDossierNom ?? ''}
        icone="folder-outline"
        onFermer={() => setRenommerDossierNom(null)}
        onValider={async (nom) => {
          const ancien = renommerDossierNom!;
          setRenommerDossierNom(null);
          await renommerDossier(ancien, nom);
          if (dossier === ancien) setDossier(nom);
        }}
      />
      <DemandeNom
        visible={nouveauDossier}
        titre="Nouveau dossier"
        initial=""
        indication="Santé, Logement, Administratif…"
        icone="folder-outline"
        libelle="Créer"
        onFermer={() => setNouveauDossier(false)}
        onValider={async (nom) => { setNouveauDossier(false); await creerDossier(nom); setDossier(nom); }}
      />
      {attente && <Attente texte={attente} />}
    </View>
  );
}

const s = StyleSheet.create({
  plein: { flex: 1, backgroundColor: c.fond },
  tete: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 4 },
  marque: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 22 },
  logo: { width: 30, height: 30, borderRadius: 9 },
  outils: { flexDirection: 'row', gap: 10, marginTop: 20 },
  recherche: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.surface, borderRadius: r.moyen, paddingLeft: 14, height: 48, borderWidth: 1, borderColor: c.ligne },
  champ: { flex: 1, color: c.texte, fontFamily: f.normal, fontSize: 16, paddingVertical: 0 },
  puce: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.surface, borderRadius: r.moyen, paddingHorizontal: 14, height: 48, borderWidth: 1, borderColor: c.ligne },
  puceTexte: { fontFamily: f.demi, fontSize: 14 },
  dossiers: { gap: 8, paddingHorizontal: 20, paddingTop: 14 },
  dossier: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1, borderColor: c.ligne, backgroundColor: c.surface },
  dossierActif: { backgroundColor: c.texte, borderColor: c.texte },
  dossierTexte: { fontFamily: f.demi, fontSize: 14 },
  dossierNombre: { fontFamily: f.moyen, fontSize: 12.5, color: c.pale },
  carte: { borderRadius: r.moyen, overflow: 'hidden', backgroundColor: c.surface2, borderWidth: 1, borderColor: c.ligne, marginBottom: 10 },
  badge: { position: 'absolute', left: 8, bottom: 8, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(11,12,16,0.75)', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  badgeTexte: { fontFamily: f.demi, fontSize: 12 },
  plus: { position: 'absolute', top: 8, right: 8, width: 36, height: 36 },
  nom: { fontFamily: f.demi, fontSize: 15, marginBottom: 2 },
  vide: { alignItems: 'center', gap: 12, marginTop: 70, paddingHorizontal: 30 },
  videHalo: { width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(98,116,255,0.12)', alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  videLogo: { width: 96, height: 96, borderRadius: 26 },
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 40, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 12 },
  galerie: { width: 60, height: 60, borderRadius: 30, backgroundColor: c.surface2, borderWidth: 1, borderColor: c.ligne, alignItems: 'center', justifyContent: 'center' },
  scanner: { borderRadius: 30, overflow: 'hidden', elevation: 10, shadowColor: c.accent },
  scannerFond: { height: 60, paddingHorizontal: 34, flexDirection: 'row', alignItems: 'center', gap: 10 },
  scannerTexte: { fontFamily: f.demi, fontSize: 17 },
});
