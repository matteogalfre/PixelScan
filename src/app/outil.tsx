import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, ToastAndroid, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Scanner } from '../../modules/scanner';
import { GrillePages, type Tuile } from '../components/GrillePages';
import { Attente, Bouton, Entete, Rond, Segment, T } from '../components/ui';
import { fichier } from '../lib/docs';
import { choisirPdf, OUTILS, sansExtension, sortie, taille, type Entree, type IdOutil, type Resultat } from '../lib/outils';
import { importerPdfs } from '../lib/scan';
import { POIDS_MAX, viserPoids } from '../lib/export';
import { locale, pl, tr } from '../lib/i18n';
import { sortieVolontaire } from '../lib/reglages';
import { signaler } from '../lib/erreurs';
import { c, f, r } from '../theme';

/** Un outil PDF : choisir le(s) fichier(s), régler, produire, puis enregistrer / partager / ouvrir. */
export default function Outil() {
  const { id } = useLocalSearchParams<{ id: IdOutil }>();
  const outil = OUTILS.find((o) => o.id === id)!;
  const ins = useSafeAreaInsets();
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const [attente, setAttente] = useState<string | null>(null);
  const [fige, setFige] = useState(false);
  // défilement de l'écran, piloté par la grille quand on tient une page près d'un bord
  const vue = useRef<ScrollView>(null);
  const decalage = useRef(0);
  const tailles = useRef({ vue: 0, contenu: 0 });
  const defiler = (dy: number) => {
    decalage.current = Math.max(0, Math.min(tailles.current.contenu - tailles.current.vue, decalage.current + dy));
    vue.current?.scrollTo({ y: decalage.current, animated: false });
  };

  const lancer = async (texte: string, f: () => Promise<Resultat | null>) => {
    setAttente(texte);
    try {
      const r = await f();
      if (r) setResultat(r);
    } catch (e) {
      signaler(e, tr('Le traitement a échoué', 'Processing failed'));
    } finally {
      setAttente(null);
    }
  };

  return (
    <View style={s.plein}>
      <Entete onRetour={() => router.back()} titre={outil.titre} sousTitre={outil.detail} />
      <ScrollView
        ref={vue}
        onScroll={(e) => { decalage.current = e.nativeEvent.contentOffset.y; }}
        onLayout={(e) => { tailles.current.vue = e.nativeEvent.layout.height; }}
        onContentSizeChange={(_, h) => { tailles.current.contenu = h; }}
        scrollEventThrottle={16}
        scrollEnabled={!fige}
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: ins.bottom + 30 }} keyboardShouldPersistTaps="handled">
        {resultat ? (
          <VueResultat r={resultat} onRecommencer={() => setResultat(null)} />
        ) : id === 'fusionner' ? <Fusionner lancer={lancer} />
          : id === 'organiser' ? <Organiser lancer={lancer} setAttente={setAttente} onGlisse={setFige} onDefiler={defiler} />
          : id === 'compresser' ? <Compresser lancer={lancer} />
          : id === 'proteger' || id === 'deverrouiller' ? <MotDePasse proteger={id === 'proteger'} lancer={lancer} />
          : id === 'images-pdf' ? <ImagesPdf lancer={lancer} onGlisse={setFige} onDefiler={defiler} />
          : id === 'pdf-images' ? <PdfImages lancer={lancer} />
          : <UnPdf libelle={tr('Numéroter les pages', 'Number pages')} lancer={lancer} faire={async (e) => {
              const dest = sortie(`${sansExtension(e.nom)} ${tr('numéroté', 'numbered')}.pdf`);
              return { chemin: dest, nom: dest.split('/').pop()!, taille: await Scanner.pdfNumeroter(e.uri, dest), mime: 'application/pdf' };
            }} />}
      </ScrollView>
      {attente && <Attente texte={attente} />}
    </View>
  );
}

type Lancer = (texte: string, f: () => Promise<Resultat | null>) => Promise<void>;

// ---------- éléments communs ----------

function Choisir({ texte, onPress, icone = 'document-outline' }: { texte: string; onPress: () => void; icone?: string }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.choisir, pressed && { opacity: 0.7 }]}>
      <View style={s.choisirRond}><Ionicons name={icone as any} size={30} color={c.accent} /></View>
      <T v="sous">{texte}</T>
      <T v="petit">{tr('Rien ne quitte le téléphone', 'Nothing leaves the phone')}</T>
    </Pressable>
  );
}

function Fichier({ e, droite }: { e: Entree; droite?: ReactNode }) {
  return (
    <View style={s.fichier}>
      <View style={s.fichierIcone}><Ionicons name="document-text" size={22} color={c.danger} /></View>
      <View style={{ flex: 1 }}>
        <T style={{ fontFamily: f.demi }} numberOfLines={1}>{e.nom}</T>
        <T v="petit">{taille(e.taille)}</T>
      </View>
      {droite}
    </View>
  );
}

function UnPdf({ libelle, lancer, faire }: { libelle: string; lancer: Lancer; faire: (e: Entree) => Promise<Resultat> }) {
  const [e, setE] = useState<Entree | null>(null);
  if (!e) return <Choisir texte={tr('Choisir un PDF', 'Choose a PDF')} onPress={async () => setE((await choisirPdf().catch(() => []))[0] ?? null)} />;
  return (
    <>
      <Fichier e={e} droite={<Rond nom="close" onPress={() => setE(null)} />} />
      <Bouton texte={libelle} onPress={() => lancer(tr('Traitement…', 'Processing…'), () => faire(e))} />
    </>
  );
}

// ---------- outils ----------

function Fusionner({ lancer }: { lancer: Lancer }) {
  const [liste, setListe] = useState<Entree[]>([]);
  const ajouter = async () => setListe([...liste, ...(await choisirPdf(true).catch(() => []))]);
  const bouger = (i: number, d: number) => {
    const l = [...liste]; const [x] = l.splice(i, 1); l.splice(Math.max(0, Math.min(l.length, i + d)), 0, x); setListe(l);
  };
  if (liste.length === 0) return <Choisir texte={tr('Choisir des PDF', 'Choose PDFs')} onPress={ajouter} />;
  return (
    <>
      <T v="petit">{tr('Le PDF final suit cet ordre. Texte et liens restent intacts.', 'The final PDF follows this order. Text and links stay intact.')}</T>
      {liste.map((e, i) => (
        <Fichier key={`${e.uri}${i}`} e={e} droite={
          <View style={{ flexDirection: 'row' }}>
            <Rond nom="chevron-up" disabled={i === 0} onPress={() => bouger(i, -1)} libelle={tr('Monter', 'Move up')} />
            <Rond nom="chevron-down" disabled={i === liste.length - 1} onPress={() => bouger(i, 1)} libelle={tr('Descendre', 'Move down')} />
            <Rond nom="close" onPress={() => setListe(liste.filter((_, k) => k !== i))} libelle={tr('Retirer', 'Remove')} />
          </View>
        } />
      ))}
      <Bouton texte={tr("Ajouter d'autres PDF", 'Add more PDFs')} icone="add" variante="secondaire" compact onPress={ajouter} />
      <Bouton
        texte={tr(`Fusionner ${liste.length} PDF`, `Merge ${liste.length} PDFs`)}
        icone="git-merge-outline"
        onPress={() => liste.length >= 2
          ? lancer(tr('Fusion…', 'Merging…'), async () => {
              const dest = sortie(`${sansExtension(liste[0].nom)} (${tr('fusion', 'merged')}).pdf`);
              return { chemin: dest, nom: dest.split('/').pop()!, taille: await Scanner.pdfFusionner(liste.map((x) => x.uri), dest), mime: 'application/pdf' };
            })
          : ToastAndroid.show(tr('Ajoutez au moins deux PDF', 'Add at least two PDFs'), ToastAndroid.SHORT)}
      />
    </>
  );
}

type PagePdf = Tuile & { page: number; rotation: number };

/** Hauteur de la grille à 2 colonnes (mêmes marges que GrillePages : 20 sur les côtés, 14 entre les cases). */
const hauteurGrille = (n: number, largeur: number) => Math.ceil(n / 2) * (((largeur - 2 * 20 - 14) / 2) * 1.35 + 16) + 40;

function Organiser({ lancer, setAttente, onGlisse, onDefiler }: { lancer: Lancer; setAttente: (t: string | null) => void; onGlisse: (g: boolean) => void; onDefiler: (dy: number) => void }) {
  const largeur = useWindowDimensions().width;
  const ins = useSafeAreaInsets();
  const [e, setE] = useState<Entree | null>(null);
  const [pages, setPages] = useState<PagePdf[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());

  const ouvrir = async () => {
    const x = (await choisirPdf().catch(() => []))[0];
    if (!x) return;
    setAttente(tr('Lecture des pages…', 'Reading pages…'));
    try {
      const n = await Scanner.pdfPages(x.uri);
      if (n < 0) { ToastAndroid.show(tr('Ce PDF est protégé : retirez d’abord son mot de passe', 'This PDF is protected: remove its password first'), ToastAndroid.LONG); return; }
      const rendus = await Scanner.importerPdf(x.uri, `${sortie('apercu')}`, 420);
      setPages(rendus.map((p, i) => ({ id: `p${i}`, miniature: p.chemin, page: i, rotation: 0 })));
      setSel(new Set());
      setE(x);
    } catch (err) {
      signaler(err, tr('Ce PDF ne peut pas être lu', 'This PDF cannot be read'));
    } finally {
      setAttente(null);
    }
  };

  if (!e) return <Choisir texte={tr('Choisir un PDF', 'Choose a PDF')} onPress={ouvrir} />;

  const cibles = sel.size ? pages.filter((p) => sel.has(p.id)) : pages;
  const basculer = (p: PagePdf) => { const n = new Set(sel); n.has(p.id) ? n.delete(p.id) : n.add(p.id); setSel(n); };
  const pivoter = () => setPages(pages.map((p) => (cibles.includes(p) ? { ...p, rotation: (p.rotation + 90) % 360 } : p)));
  const retirer = () => {
    if (sel.size === pages.length) { ToastAndroid.show(tr('Gardez au moins une page', 'Keep at least one page'), ToastAndroid.SHORT); return; }
    setPages(pages.filter((p) => !sel.has(p.id)));
    setSel(new Set());
  };
  const produire = (liste: PagePdf[], suffixe: string) => lancer(tr('Enregistrement…', 'Saving…'), async () => {
    const dest = sortie(`${sansExtension(e.nom)}${suffixe}.pdf`);
    const t = await Scanner.pdfOrganiser(e.uri, liste.map((p) => p.page), liste.map((p) => p.rotation), dest);
    return { chemin: dest, nom: dest.split('/').pop()!, taille: t, mime: 'application/pdf' };
  });

  return (
    <View style={{ marginHorizontal: -16, minHeight: 500 }}>
      <View style={{ paddingHorizontal: 16, gap: 10 }}>
        <Fichier e={e} droite={<Rond nom="close" onPress={() => { setE(null); setPages([]); }} />} />
        <T v="petit">{tr(`Touchez pour cocher · appui long pour déplacer · ${pages.length} ${pl(pages.length, 'page', 'pages')}`, `Tap to select · long press to move · ${pages.length} ${pl(pages.length, 'page', 'pages')}`)}</T>
        <View style={s.actions}>
          <Bouton texte={sel.size ? tr(`Pivoter (${sel.size})`, `Rotate (${sel.size})`) : tr('Tout pivoter', 'Rotate all')} icone="refresh-outline" variante="secondaire" compact onPress={pivoter} style={{ flex: 1 }} />
          <Bouton texte={sel.size === pages.length ? tr('Aucune', 'None') : tr('Toutes', 'All')} variante="secondaire" compact onPress={() => setSel(sel.size === pages.length ? new Set() : new Set(pages.map((p) => p.id)))} style={{ flex: 1 }} />
        </View>
        {sel.size > 0 && (
          <View style={s.actions}>
            <Bouton texte={tr(`Retirer (${sel.size})`, `Remove (${sel.size})`)} icone="trash-outline" variante="danger" compact onPress={retirer} style={{ flex: 1 }} />
            <Bouton texte={tr(`Extraire (${sel.size})`, `Extract (${sel.size})`)} icone="exit-outline" variante="secondaire" compact onPress={() => produire(pages.filter((p) => sel.has(p.id)), tr(' (extrait)', ' (extract)'))} style={{ flex: 1 }} />
          </View>
        )}
      </View>
      <View style={{ height: hauteurGrille(pages.length, largeur) }}>
        <GrillePages pages={pages} colonnes={2} selection={sel} onOuvrir={basculer} onReordonner={setPages} basDePage={20} onGlisse={onGlisse} onDefilerParent={onDefiler} />
      </View>
      <View style={{ paddingHorizontal: 16, paddingBottom: ins.bottom }}>
        <Bouton texte={tr('Enregistrer le PDF', 'Save PDF')} icone="checkmark" onPress={() => produire(pages, tr(' (modifié)', ' (edited)'))} />
      </View>
    </View>
  );
}

function Compresser({ lancer }: { lancer: Lancer }) {
  const [niveau, setNiveau] = useState<'0' | '1' | '2' | 'poids'>('1');
  const [poids, setPoids] = useState(`${POIDS_MAX[1]}`);
  const aide = {
    '0': tr('Images à peine retouchées : pour imprimer.', 'Images barely touched: for printing.'),
    '1': tr('Le bon compromis pour un mail.', 'The right balance for email.'),
    '2': tr('Le plus léger, lisible à l’écran.', 'Smallest, readable on screen.'),
    poids: tr('Pour les sites qui refusent les fichiers trop lourds : la meilleure qualité qui tient sous ce poids.', 'For sites that reject large files: the best quality that fits under this size.'),
  };
  return (
    <>
      <T v="label">{tr('Niveau', 'Level')}</T>
      <Segment
        options={[{ id: '0', libelle: tr('Légère', 'Light') }, { id: '1', libelle: tr('Moyenne', 'Medium') }, { id: '2', libelle: tr('Forte', 'Strong') }, { id: 'poids', libelle: tr('Poids max', 'Max size') }]}
        valeur={niveau}
        onChange={setNiveau}
      />
      {niveau === 'poids' && (
        <Segment options={POIDS_MAX.map((p) => ({ id: `${p}`, libelle: taille(p) }))} valeur={poids} onChange={setPoids} />
      )}
      <T v="petit">{aide[niveau]} {tr("Le texte n'est pas touché, seules les images sont réduites.", 'Text is untouched, only images are reduced.')}</T>
      <UnPdf
        libelle={tr('Compresser', 'Compress')}
        lancer={lancer}
        faire={async (e) => {
          const dest = sortie(`${sansExtension(e.nom)} (${tr('compressé', 'compressed')}).pdf`);
          if (niveau !== 'poids') {
            const t = await Scanner.pdfCompresser(e.uri, Number(niveau), dest);
            return { chemin: dest, nom: dest.split('/').pop()!, taille: t, avant: e.taille, mime: 'application/pdf' };
          }
          const max = Number(poids);
          // déjà sous le poids voulu : rien à faire, on rend le fichier tel quel
          if (e.taille > 0 && e.taille <= max) {
            ToastAndroid.show(tr(`Ce PDF fait déjà moins de ${taille(max)}`, `This PDF is already under ${taille(max)}`), ToastAndroid.LONG);
            await Scanner.copier(e.uri, dest).catch(async () => Scanner.pdfOrganiser(e.uri, [...Array(await Scanner.pdfPages(e.uri)).keys()], [], dest));
            return { chemin: dest, nom: dest.split('/').pop()!, taille: e.taille, avant: e.taille, mime: 'application/pdf' };
          }
          const r = await viserPoids(max, dest, (x, chemin) => Scanner.pdfReduire(e.uri, x.cote, x.jpeg / 100, chemin));
          if (!r.atteint) {
            ToastAndroid.show(
              tr(`Impossible de descendre sous ${taille(max)} : le texte ou les polices pèsent déjà trop`, `Could not get below ${taille(max)}: text or fonts already weigh too much`),
              ToastAndroid.LONG,
            );
          }
          return { chemin: r.chemin, nom: dest.split('/').pop()!, taille: r.taille, avant: e.taille, mime: 'application/pdf' };
        }}
      />
    </>
  );
}

function MotDePasse({ proteger, lancer }: { proteger: boolean; lancer: Lancer }) {
  const [e, setE] = useState<Entree | null>(null);
  const [mdp, setMdp] = useState('');
  const [mdp2, setMdp2] = useState('');
  const [voir, setVoir] = useState(false);
  // d'abord le fichier, ensuite le mot de passe
  if (!e) return <Choisir texte={tr('Choisir un PDF', 'Choose a PDF')} onPress={async () => setE((await choisirPdf().catch(() => []))[0] ?? null)} />;
  const erreur = proteger && mdp2.length > 0 && mdp !== mdp2 ? tr('Les deux mots de passe diffèrent', 'The passwords do not match') : null;
  const ok = mdp.length >= (proteger ? 4 : 1) && (!proteger || mdp === mdp2);
  const faire = () => lancer(tr('Traitement…', 'Processing…'), async () => {
    const dest = sortie(`${sansExtension(e.nom)}${proteger ? tr(' (protégé)', ' (protected)') : ''}.pdf`);
    const t = proteger ? await Scanner.pdfProteger(e.uri, mdp, dest) : await Scanner.pdfDeverrouiller(e.uri, mdp, dest);
    return { chemin: dest, nom: dest.split('/').pop()!, taille: t, mime: 'application/pdf' };
  });
  return (
    <>
      <Fichier e={e} droite={<Rond nom="close" onPress={() => setE(null)} libelle={tr('Changer de fichier', 'Change file')} />} />
      <Champ valeur={mdp} onChange={setMdp} indication={proteger ? tr('Nouveau mot de passe', 'New password') : tr('Mot de passe actuel', 'Current password')} secret={!voir}
        droite={<Rond nom={voir ? 'eye-off-outline' : 'eye-outline'} onPress={() => setVoir(!voir)} libelle={voir ? tr('Masquer le mot de passe', 'Hide password') : tr('Afficher le mot de passe', 'Show password')} />} />
      {proteger && <T v="petit" style={{ marginTop: -6, marginLeft: 4 }}>{tr('Au moins 4 caractères.', 'At least 4 characters.')}</T>}
      {proteger && <Champ valeur={mdp2} onChange={setMdp2} indication={tr('Confirmer le mot de passe', 'Confirm password')} secret={!voir} />}
      {erreur && <T v="petit" style={{ color: c.danger }}>{erreur}</T>}
      {proteger && <T v="petit">{tr('Sans ce mot de passe, le PDF ne pourra plus être ouvert : PixelScan ne le garde pas.', 'Without this password the PDF cannot be opened again: PixelScan does not keep it.')}</T>}
      <Bouton
        texte={proteger ? tr('Protéger', 'Protect') : tr('Retirer le mot de passe', 'Remove the password')}
        icone={proteger ? 'lock-closed-outline' : 'lock-open-outline'}
        desactive={!ok}
        onPress={faire}
      />
    </>
  );
}

function ImagesPdf({ lancer, onGlisse, onDefiler }: { lancer: Lancer; onGlisse: (g: boolean) => void; onDefiler: (dy: number) => void }) {
  const largeur = useWindowDimensions().width;
  const [images, setImages] = useState<Tuile[]>([]);
  const ajouter = async () => {
    sortieVolontaire();
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, quality: 1 });
    if (!r.canceled) setImages([...images, ...r.assets.map((a, i) => ({ id: `${Date.now()}${i}`, miniature: a.uri }))]);
  };
  if (images.length === 0) return <Choisir texte={tr('Choisir des photos', 'Choose photos')} icone="images-outline" onPress={ajouter} />;
  return (
    <View style={{ marginHorizontal: -16 }}>
      <View style={{ paddingHorizontal: 16, gap: 10 }}>
        <T v="petit">{tr("Appui long pour changer l'ordre · une photo par page A4", 'Long press to reorder · one photo per A4 page')}</T>
      </View>
      <View style={{ height: hauteurGrille(images.length, largeur) }}>
        <GrillePages pages={images} colonnes={2} onOuvrir={(p) => setImages(images.filter((x) => x.id !== p.id))} onReordonner={setImages} basDePage={20} onGlisse={onGlisse} onDefilerParent={onDefiler} />
      </View>
      <View style={{ paddingHorizontal: 16, gap: 10 }}>
        <T v="petit">{tr('Touchez une photo pour la retirer.', 'Tap a photo to remove it.')}</T>
        <Bouton texte={tr('Ajouter des photos', 'Add photos')} icone="add" variante="secondaire" compact onPress={ajouter} />
        <Bouton
          texte={tr(`Créer le PDF (${images.length} ${pl(images.length, 'page', 'pages')})`, `Create PDF (${images.length} ${pl(images.length, 'page', 'pages')})`)}
          icone="document-outline"
          onPress={() => lancer(tr('Création du PDF…', 'Creating PDF…'), async () => {
            const dest = sortie(`${tr('Photos', 'Photos')} ${new Date().toLocaleDateString(locale).replace(/\//g, '-')}.pdf`);
            await Scanner.pdf(images.map((x) => x.miniature), dest, 2400, 88);
            return { chemin: dest, nom: dest.split('/').pop()!, taille: await Scanner.tailleFichier(dest), mime: 'application/pdf' };
          })}
        />
      </View>
    </View>
  );
}

function PdfImages({ lancer }: { lancer: Lancer }) {
  return (
    <UnPdf
      libelle={tr('Convertir en images', 'Convert to images')}
      lancer={lancer}
      faire={async (e) => {
        const dossier = sortie(sansExtension(e.nom));
        const rendus = await Scanner.importerPdf(e.uri, dossier, 2400);
        const fichiers: string[] = [];
        for (let i = 0; i < rendus.length; i++) {
          const dest = `${dossier}/${sansExtension(e.nom)}_${i + 1}.jpg`;
          fichiers.push(await Scanner.deplacer(rendus[i].chemin, dest));
        }
        let total = 0;
        for (const x of fichiers) total += await Scanner.tailleFichier(x);
        return { chemin: fichiers[0], nom: `${fichiers.length} ${pl(fichiers.length, 'image', 'images')}`, taille: total, mime: 'image/jpeg', plusieurs: fichiers };
      }}
    />
  );
}

function Champ({ valeur, onChange, indication, secret, droite }: { valeur: string; onChange: (v: string) => void; indication: string; secret?: boolean; droite?: ReactNode }) {
  return (
    <View style={s.champCadre}>
      <Ionicons name="key-outline" size={19} color={c.doux} />
      <TextInput
        value={valeur}
        onChangeText={onChange}
        placeholder={indication}
        placeholderTextColor={c.pale}
        secureTextEntry={secret}
        autoCapitalize="none"
        autoCorrect={false}
        selectionColor={c.accent}
        cursorColor={c.accent}
        style={s.champ}
      />
      {droite}
    </View>
  );
}

// ---------- résultat ----------

function VueResultat({ r, onRecommencer }: { r: Resultat; onRecommencer: () => void }) {
  const [fait, setFait] = useState<string | null>(null);
  const fichiers = r.plusieurs ?? [r.chemin];
  const gain = r.avant && r.avant > 0 ? Math.round((1 - r.taille / r.avant) * 100) : null;

  const enregistrer = async () => {
    try {
      let ou = '';
      for (const x of fichiers) ou = await Scanner.enregistrer(x, x.split('/').pop()!, r.mime);
      // le module rend « PixelScan/<nom final> » (Android peut ajouter « (1) » si le nom existe déjà)
      setFait(fichiers.length > 1
        ? tr(`${fichiers.length} fichiers dans Téléchargements/PixelScan`, `${fichiers.length} files in Downloads/PixelScan`)
        : `${tr('Téléchargements', 'Downloads')}/${ou}`);
    } catch (e) {
      signaler(e, tr('Enregistrement impossible', 'Could not save'));
    }
  };

  return (
    <View style={{ gap: 14 }}>
      <View style={s.resultat}>
        <View style={s.okRond}><Ionicons name="checkmark" size={34} color={c.fond} /></View>
        <T v="sous" style={{ textAlign: 'center' }} numberOfLines={2}>{r.nom}</T>
        <T v="petit" style={{ fontSize: 15 }}>
          {r.avant ? `${taille(r.avant)} → ${taille(r.taille)}${gain !== null ? ` (${gain > 0 ? '−' : '+'}${Math.abs(gain)} %)` : ''}` : taille(r.taille)}
        </T>
        {r.mime.startsWith('image/') && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {fichiers.slice(0, 12).map((x) => <Image key={x} source={fichier(x)} style={s.vignette} contentFit="cover" />)}
          </ScrollView>
        )}
      </View>
      {fait && <T v="petit" style={{ color: c.menthe, textAlign: 'center' }}>{tr(`Enregistré : ${fait}`, `Saved: ${fait}`)}</T>}
      <Bouton texte={tr('Enregistrer dans Téléchargements', 'Save to Downloads')} icone="download-outline" onPress={enregistrer} />
      <Bouton texte={tr('Partager', 'Share')} icone="share-social-outline" variante="secondaire" onPress={() => { sortieVolontaire(); Scanner.partager(fichiers, r.mime, r.nom); }} />
      {r.mime === 'application/pdf' && (
        <Bouton
          texte={tr('Ouvrir dans PixelScan', 'Open in PixelScan')}
          icone="albums-outline"
          variante="secondaire"
          onPress={async () => {
            const { dernier } = await importerPdfs([{ uri: r.chemin, nom: r.nom }]);
            if (dernier) router.replace({ pathname: '/doc/[id]', params: { id: dernier } });
          }}
        />
      )}
      <Pressable onPress={onRecommencer} style={{ alignSelf: 'center', padding: 8 }}>
        <T v="petit" style={{ color: c.accent }}>{tr('Recommencer avec un autre fichier', 'Start over with another file')}</T>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  plein: { flex: 1, backgroundColor: c.fond },
  choisir: { alignItems: 'center', gap: 8, paddingVertical: 44, borderRadius: r.grand, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.pale, marginTop: 10 },
  choisirRond: { width: 68, height: 68, borderRadius: 34, backgroundColor: 'rgba(98,116,255,0.14)', alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  fichier: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.surface, borderRadius: r.moyen, padding: 12, borderWidth: 1, borderColor: c.ligne },
  fichierIcone: { width: 42, height: 42, borderRadius: 12, backgroundColor: 'rgba(255,107,107,0.12)', alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: 10 },
  champCadre: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.surface, borderRadius: 16, paddingLeft: 14, borderWidth: 1.5, borderColor: c.ligne },
  champ: { flex: 1, color: c.texte, fontFamily: f.moyen, fontSize: 16, paddingVertical: 13 },
  resultat: { alignItems: 'center', gap: 8, backgroundColor: c.surface, borderRadius: r.grand, padding: 24, borderWidth: 1, borderColor: c.ligne },
  okRond: { width: 64, height: 64, borderRadius: 32, backgroundColor: c.menthe, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  vignette: { width: 64, height: 86, borderRadius: 8, backgroundColor: c.surface2 },
});
