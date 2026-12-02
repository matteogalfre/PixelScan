import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MenuDoc, ouvrirDoc } from '../components/MenuDoc';
import { Attente, Bouton, DemandeNom, Feuille, LigneMenu, Rond, T } from '../components/ui';
import { creerDossier, dateCourte, fichier, modifierDossier, nbPages, useDocs, useDossiers, type Doc, type Dossier } from '../lib/docs';
import { EditeurDossier } from '../components/EditeurDossier';
import { depuisGalerie, depuisPdf, scanner } from '../lib/scan';
import { OUTILS } from '../lib/outils';
import { locale, tr } from '../lib/i18n';
import { c, degradeAccent, f, r } from '../theme';

/** Pour chercher sans tenir compte des accents ni des majuscules (« ete » trouve « Été »). */
const sansAccents = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const TRIS = [
  { id: 'recent', libelle: tr('Récents', 'Newest') },
  { id: 'ancien', libelle: tr('Anciens', 'Oldest') },
  { id: 'nom', libelle: tr('Nom', 'Name') },
] as const;
type Tri = (typeof TRIS)[number]['id'];

export default function Accueil() {
  const ins = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const docs = useDocs();
  const [recherche, setRecherche] = useState('');
  const [chercher, setChercher] = useState(false);
  const [onglet, setOnglet] = useState<'docs' | 'outils'>('docs');
  const [tri, setTri] = useState<Tri>('recent');
  const [choixTri, setChoixTri] = useState(false);
  const [plus, setPlus] = useState(false);
  const [menu, setMenu] = useState<Doc | undefined>();
  const [importer, setImporter] = useState(false);
  const [attente, setAttente] = useState<string | null>(null);
  const dossiers = useDossiers();
  const [dossier, setDossier] = useState<string | null>(null);
  const [modifier, setModifier] = useState<Dossier | null>(null);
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
    const q = sansAccents(recherche.trim());
    const dansDossier = dossier ? docs.filter((d) => d.dossier === dossier) : docs;
    const l = q ? dansDossier.filter((d) => sansAccents(d.nom).includes(q)) : [...dansDossier];
    if (tri === 'recent') l.sort((a, b) => b.cree - a.cree);
    else if (tri === 'ancien') l.sort((a, b) => a.cree - b.cree);
    else l.sort((a, b) => a.nom.localeCompare(b.nom, locale));
    return l;
  }, [docs, recherche, tri, dossier]);

  const larg = (width - 16 * 2 - 12) / 2;
  const pages = docs.reduce((n, d) => n + d.pages.length, 0);

  const enTete = (
    <View style={[s.tete, { paddingTop: ins.top + 6 }]}>
      {chercher ? (
        <View style={s.recherche}>
          <Ionicons name="search" size={19} color={c.doux} />
          <TextInput
            autoFocus
            value={recherche}
            onChangeText={setRecherche}
            placeholder={tr('Rechercher un document', 'Search documents')}
            placeholderTextColor={c.pale}
            selectionColor={c.accent}
            cursorColor={c.accent}
            style={s.champ}
          />
          <Rond nom="close" taille={20} onPress={() => { setRecherche(''); setChercher(false); }} style={{ width: 40, height: 40 }} />
        </View>
      ) : (
        <View style={s.ligneTitre}>
          <Image source={require('../../assets/icon.png')} style={s.logo} />
          <T v="titre" style={s.titre} numberOfLines={1} ajuster>{tr('Documents', 'Documents')}</T>
          {docs.length > 0 && <T style={s.compte}>{docs.length}</T>}
          <View style={{ flex: 1 }} />
          <View style={s.boutonsTete}>
            {docs.length > 0 && (
              <>
                <Rond nom="download-outline" variante="plein" taille={20} style={s.rondTete} libelle={tr('Importer', 'Import')} onPress={() => setImporter(true)} />
                <Rond nom="search" variante="plein" taille={20} style={s.rondTete} libelle={tr('Rechercher', 'Search')} onPress={() => setChercher(true)} />
              </>
            )}
            <Rond nom="ellipsis-vertical" variante="plein" taille={20} style={s.rondTete} libelle={tr('Plus d’options', 'More options')} onPress={() => setPlus(true)} />
          </View>
        </View>
      )}
      {docs.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.dossiers} style={{ marginHorizontal: -16 }} keyboardShouldPersistTaps="handled">
          <Pressable onPress={() => setDossier(null)} style={[s.dossier, !dossier && s.dossierActif]} accessibilityRole="button" accessibilityState={{ selected: !dossier }}>
            <T style={[s.dossierTexte, !dossier && { color: c.fond }]}>{tr('Tous', 'All')}</T>
          </Pressable>
          {dossiers.map((d) => {
            const actif = dossier === d.nom;
            const n = docs.filter((x) => x.dossier === d.nom).length;
            return (
              <Pressable
                key={d.nom}
                onPress={() => setDossier(actif ? null : d.nom)}
                onLongPress={() => setModifier(d)}
                accessibilityRole="button"
                accessibilityLabel={tr(`Dossier ${d.nom}, ${n} document${n > 1 ? 's' : ''}`, `Folder ${d.nom}, ${n} document${n > 1 ? 's' : ''}`)}
                accessibilityHint={tr('Appui long pour le modifier', 'Long press to edit')}
                accessibilityState={{ selected: actif }}
                style={[s.dossier, { borderColor: actif ? d.couleur : `${d.couleur}55` }, actif && { backgroundColor: d.couleur }]}
              >
                <Ionicons name={d.icone as any} size={14} color={actif ? c.fond : d.couleur} />
                <T style={[s.dossierTexte, actif && { color: c.fond }]}>{d.nom}</T>
                <T style={[s.dossierNombre, actif && { color: c.fond }]}>{n}</T>
              </Pressable>
            );
          })}
          <Pressable onPress={() => setNouveauDossier(true)} style={[s.dossier, { borderStyle: 'dashed' }]} accessibilityLabel={tr('Nouveau dossier', 'New folder')}>
            <Ionicons name="add" size={16} color={c.doux} />
            {dossiers.length === 0 && <T style={s.dossierTexte}>{tr('Dossier', 'Folder')}</T>}
          </Pressable>
        </ScrollView>
      )}
    </View>
  );

  return (
    <View style={s.plein}>
      {onglet === 'outils' ? (
        <ScrollView contentContainerStyle={[s.outils, { paddingTop: ins.top + 10, paddingBottom: 150 + ins.bottom }]}>
          <View style={s.ligneTitre}>
            <Image source={require('../../assets/icon.png')} style={s.logo} />
            <T v="titre" style={s.titre}>{tr('Outils', 'Tools')}</T>
            <View style={{ flex: 1 }} />
            <Rond nom="settings-outline" variante="plein" libelle={tr('Réglages', 'Settings')} onPress={() => router.push('/reglages')} />
          </View>
          <T v="petit" style={{ marginBottom: 6 }}>{tr("Pour les PDF de votre téléphone. Texte et liens restent intacts, rien ne quitte l'appareil.", 'For the PDFs on your phone. Text and links stay intact, nothing leaves the device.')}</T>
          <View style={s.grilleOutils}>
            {OUTILS.map((o) => (
              <Pressable
                key={o.id}
                onPress={() => router.push({ pathname: '/outil', params: { id: o.id } })}
                style={({ pressed }) => [s.outil, pressed && { opacity: 0.75, transform: [{ scale: 0.98 }] }]}
              >
                <View style={[s.outilIcone, { backgroundColor: `${o.couleur}22` }]}>
                  <Ionicons name={o.icone as any} size={24} color={o.couleur} />
                </View>
                <T style={s.outilTitre}>{o.titre}</T>
                <T v="petit" numberOfLines={2}>{o.detail}</T>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      ) : (
      <>
      {enTete}
      <FlatList
        data={liste}
        keyExtractor={(d) => d.id}
        numColumns={2}
        columnWrapperStyle={{ gap: 12, paddingHorizontal: 16 }}
        contentContainerStyle={{ gap: 16, paddingTop: 6, paddingBottom: 150 + ins.bottom }}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          docs.length === 0 ? (
            <View style={s.vide}>
              <View style={s.videHalo}>
                <Image source={require('../../assets/icon.png')} style={s.videLogo} />
              </View>
              <T v="sous" style={{ textAlign: 'center' }}>{tr('Votre premier scan', 'Your first scan')}</T>
              <T v="petit" style={{ textAlign: 'center', fontSize: 15, lineHeight: 22 }}>
                {tr('Posez une feuille sur une surface sombre,\nPixelScan la repère, il ne reste qu’à appuyer.', 'Place a page on a dark surface,\nPixelScan finds it, you just tap the shutter.')}
              </T>
              <Bouton texte={tr('Importer des photos ou un PDF', 'Import photos or a PDF')} icone="download-outline" variante="secondaire" compact onPress={() => setImporter(true)} style={{ alignSelf: 'stretch', marginTop: 10 }} />
            </View>
          ) : (
            <T v="petit" style={{ textAlign: 'center', marginTop: 40 }}>{dossier && !recherche ? tr(`Le dossier « ${dossier} » est vide.\nRangez-y un document avec ⋯ → Ranger dans un dossier.`, `The folder “${dossier}” is empty.\nAdd a document with ⋯ → Move to folder.`) : tr('Aucun document ne correspond.', 'No matching documents.')}</T>
          )
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => ouvrirDoc(item.id)}
            accessibilityRole="button"
            accessibilityLabel={`${item.nom}, ${nbPages(item.pages.length)}, ${dateCourte(item.cree)}`}
            style={({ pressed }) => [{ width: larg }, pressed && { opacity: 0.75, transform: [{ scale: 0.98 }] }]}
          >
            <View style={[s.carte, { height: larg * 1.3 }]}>
              <Image source={fichier(item.pages[0]?.miniature ?? '')} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={item.id} transition={150} />
              {item.pages.length > 1 && (
                <View style={s.badge}>
                  <Ionicons name="copy-outline" size={12} color={c.texte} />
                  <T style={s.badgeTexte}>{item.pages.length}</T>
                </View>
              )}
              <Rond nom="ellipsis-horizontal" taille={18} variante="verre" libelle={tr(`Options de ${item.nom}`, `Options for ${item.nom}`)} onPress={() => setMenu(item)} style={s.plus} />
            </View>
            <T style={s.nom} numberOfLines={1}>{item.nom}</T>
            <T v="petit">{dateCourte(item.cree)}</T>
          </Pressable>
        )}
      />
      </>
      )}

      <LinearGradient colors={['rgba(11,12,16,0)', c.fond]} style={[s.dock, { paddingBottom: ins.bottom + 14 }]} pointerEvents="box-none">
        <Onglet icone="albums" texte={tr('Documents', 'Documents')} actif={onglet === 'docs'} onPress={() => setOnglet('docs')} />
        <Pressable onPress={() => scanner('nouveau')} style={({ pressed }) => [s.scanner, pressed && { transform: [{ scale: 0.97 }] }]}>
          <LinearGradient colors={degradeAccent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.scannerFond}>
            <Ionicons name="scan" size={26} color={c.texte} />
            <T style={s.scannerTexte}>{tr('Scanner', 'Scan')}</T>
          </LinearGradient>
        </Pressable>
        <Onglet icone="construct" texte={tr('Outils', 'Tools')} actif={onglet === 'outils'} onPress={() => setOnglet('outils')} />
      </LinearGradient>

      <Feuille visible={plus} onFermer={() => setPlus(false)}>
        {docs.length > 1 && (
          <LigneMenu
            icone="swap-vertical"
            texte={tr('Trier', 'Sort')}
            detail={{ recent: tr('Les plus récents', 'Newest first'), ancien: tr('Les plus anciens', 'Oldest first'), nom: tr('Nom (A → Z)', 'Name (A → Z)') }[tri]}
            onPress={() => { setPlus(false); setTimeout(() => setChoixTri(true), 250); }}
          />
        )}
        <LigneMenu icone="settings-outline" texte={tr('Réglages', 'Settings')} detail={tr('Verrouillage, prise automatique, langue', 'App lock, auto capture, language')} onPress={() => { setPlus(false); router.push('/reglages'); }} />
      </Feuille>

      <Feuille visible={choixTri} onFermer={() => setChoixTri(false)} titre={tr('Trier par', 'Sort by')}>
        {TRIS.map((t) => (
          <LigneMenu
            key={t.id}
            icone={t.id === tri ? 'checkmark-circle' : 'ellipse-outline'}
            texte={{ recent: tr('Les plus récents', 'Newest first'), ancien: tr('Les plus anciens', 'Oldest first'), nom: tr('Nom (A → Z)', 'Name (A → Z)') }[t.id]}
            onPress={() => { setTri(t.id); setChoixTri(false); }}
          />
        ))}
      </Feuille>

      <Feuille visible={importer} onFermer={() => setImporter(false)} titre={tr('Importer', 'Import')}>
        <LigneMenu
          icone="images-outline"
          texte={tr('Photos', 'Photos')}
          detail={tr('Depuis la galerie, recadrées comme un scan', 'From the gallery, cropped like a scan')}
          onPress={async () => { setImporter(false); if (await depuisGalerie('nouveau')) router.push('/recadrage'); }}
        />
        <LigneMenu icone="document-outline" texte={tr('Fichier PDF', 'PDF file')} detail={tr('Chaque page devient une page du document', 'Each page becomes a page of the document')} onPress={importerPdf} />
        <LigneMenu icone="card-outline" texte={tr("Carte d'identité", 'ID card')} detail={tr('Recto et verso sur une seule page A4', 'Front and back on a single A4 page')} onPress={() => { setImporter(false); scanner('nouveau', undefined, true); }} />
      </Feuille>

      <MenuDoc doc={menu} onFermer={() => setMenu(undefined)} apresFusion={(id) => ouvrirDoc(id)} />

      <EditeurDossier
        visible={nouveauDossier || !!modifier}
        titre={modifier ? tr('Modifier le dossier', 'Edit folder') : tr('Nouveau dossier', 'New folder')}
        initial={modifier ?? undefined}
        existants={dossiers}
        onFermer={() => { setNouveauDossier(false); setModifier(null); }}
        onSupprimer={modifier ? async () => {
          const n = modifier.nom; setModifier(null);
          if (dossier === n) setDossier(null);
          await modifierDossier(n, undefined);
        } : undefined}
        onValider={async (d) => {
          if (modifier) {
            const ancien = modifier.nom; setModifier(null);
            await modifierDossier(ancien, d);
            if (dossier === ancien) setDossier(d.nom);
          } else {
            setNouveauDossier(false);
            await creerDossier(d);
            setDossier(d.nom);
          }
        }}
      />
      {attente && <Attente texte={attente} />}
    </View>
  );
}

function Onglet({ icone, texte, actif, onPress }: { icone: string; texte: string; actif: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={s.onglet} accessibilityRole="tab" accessibilityState={{ selected: actif }}>
      <Ionicons name={(actif ? icone : `${icone}-outline`) as any} size={24} color={actif ? c.texte : c.pale} />
      <T style={[s.ongletTexte, actif && { color: c.texte }]}>{texte}</T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  onglet: { width: 84, alignItems: 'center', gap: 3, paddingVertical: 6 },
  ongletTexte: { fontFamily: f.demi, fontSize: 12, color: c.pale },
  outils: { paddingHorizontal: 16, gap: 8 },
  grilleOutils: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  outil: { width: '48%', flexGrow: 1, backgroundColor: c.surface, borderRadius: r.moyen, padding: 16, gap: 6, borderWidth: 1, borderColor: c.ligne },
  outilIcone: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  outilTitre: { fontFamily: f.demi, fontSize: 15.5 },
  plein: { flex: 1, backgroundColor: c.fond },
  tete: { paddingHorizontal: 16, paddingBottom: 6, backgroundColor: c.fond, gap: 10 },
  ligneTitre: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48 },
  titre: { fontSize: 26, flexShrink: 1 },
  boutonsTete: { flexDirection: 'row', gap: 4 },
  rondTete: { width: 40, height: 40 },
  compte: { fontFamily: f.demi, fontSize: 14, color: c.doux, backgroundColor: c.surface2, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  logo: { width: 30, height: 30, borderRadius: 9 },
  recherche: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.surface, borderRadius: r.moyen, paddingLeft: 14, height: 48, borderWidth: 1, borderColor: c.accent },
  champ: { flex: 1, color: c.texte, fontFamily: f.normal, fontSize: 16, paddingVertical: 0 },
  puce: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.surface, borderRadius: r.moyen, paddingHorizontal: 14, height: 48, borderWidth: 1, borderColor: c.ligne },
  puceTexte: { fontFamily: f.demi, fontSize: 14 },
  dossiers: { gap: 8, paddingHorizontal: 16 },
  dossier: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 13, borderRadius: 17, borderWidth: 1, borderColor: c.ligne, backgroundColor: c.surface },
  dossierActif: { backgroundColor: c.texte, borderColor: c.texte },
  dossierTexte: { fontFamily: f.demi, fontSize: 13.5 },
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
