import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Animated, BackHandler, Pressable, StyleSheet, ToastAndroid, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Scanner, ScannerView, type Detection, type Prise, type ScannerViewRef } from '../../modules/scanner';
import { Attente, Bouton, Feuille, LigneMenu, Rond, T } from '../components/ui';
import { COINS_PLEINS, getBrouillon, setBrouillon, useBrouillon } from '../lib/brouillon';
import { fichier, nouvelId } from '../lib/docs';
import { CACHE, depuisFichiers, depuisGalerie } from '../lib/scan';
import { c, f } from '../theme';
import { pl, tr } from '../lib/i18n';
import { reglages } from '../lib/reglages';

export default function Viseur() {
  const ins = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const ref = useRef<ScannerViewRef>(null);
  const b = useBrouillon();
  const [autorise, setAutorise] = useState<boolean | null>(null);
  const [torche, setTorche] = useState(false);
  const [auto, setAuto] = useState(() => reglages().captureAuto);
  const [det, setDet] = useState<Detection>({ found: false, stable: false });
  const flash = useRef(new Animated.Value(0)).current;
  const [importer, setImporter] = useState(false);
  const [attente, setAttente] = useState<string | null>(null);

  // PDF ou images pris dans les fichiers du téléphone (Documents, Téléchargements, Drive…).
  const importerFichiers = async () => {
    setImporter(false);
    try {
      const r = await depuisFichiers(b.mode, b.docId, true, setAttente);
      setAttente(null);
      if (r.images > 0) return router.replace('/recadrage');
      if (r.pdfs === 0) return;
      if (getBrouillon().pages.length > 0) {
        // des pages déjà prises attendent : on reste dans le viseur, le PDF est déjà rangé
        ToastAndroid.show(tr(`${r.pdfs} PDF importé(s)`, `${r.pdfs} PDF(s) imported`), ToastAndroid.SHORT);
      } else if (b.mode === 'ajout' && b.docId) {
        router.back();
      } else if (r.dernier && r.pdfs === 1) {
        router.replace({ pathname: '/doc/[id]', params: { id: r.dernier } });
      } else {
        router.back();
      }
    } finally {
      setAttente(null);
    }
  };
  const saut = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Scanner.requestPermission().then((r) => setAutorise(r.granted));
  }, []);

  const quitter = () => {
    if (b.pages.length === 0) { router.back(); return true; }
    Alert.alert(tr('Abandonner ce scan ?', 'Discard this scan?'), tr(`${b.pages.length} ${pl(b.pages.length, 'page prise sera perdue', 'pages prises seront perdues')}.`, `${b.pages.length} ${pl(b.pages.length, 'page taken will be lost', 'pages taken will be lost')}.`), [
      { text: tr('Continuer', 'Keep scanning'), style: 'cancel' },
      { text: tr('Abandonner', 'Discard'), style: 'destructive', onPress: () => { setBrouillon((x) => ({ ...x, pages: [] })); Scanner.supprimer(CACHE); router.back(); } },
    ]);
    return true;
  };

  useEffect(() => {
    const h = BackHandler.addEventListener('hardwareBackPress', quitter);
    return () => h.remove();
  });

  const carte = !!b.carte;
  useEffect(() => {
    // carte : recto puis verso, et on passe au recadrage
    if (carte && b.pages.length >= 2) router.replace('/recadrage');
  }, [carte, b.pages.length]);

  const surPrise = (p: Prise) => {
    if (!p.uri) return;
    if (carte && getBrouillon().pages.length >= 2) return;
    flash.setValue(0.9);
    Animated.timing(flash, { toValue: 0, duration: 280, useNativeDriver: true }).start();
    saut.setValue(0.6);
    Animated.spring(saut, { toValue: 1, useNativeDriver: true, friction: 4 }).start();
    const coins = p.detected && p.corners ? p.corners : null;
    setBrouillon((x) => ({
      ...x,
      pages: [...x.pages, {
        id: nouvelId(), source: p.uri!, largeur: p.width ?? 0, hauteur: p.height ?? 0,
        coins: coins ?? COINS_PLEINS, detectes: coins,
      }],
    }));
  };

  const consigne = det.capturing
    ? tr('Capture…', 'Capturing…')
    : carte && !det.found
      ? (b.pages.length === 0 ? tr('Recto de la carte', 'Front of the card') : tr('Verso de la carte', 'Back of the card'))
      : !det.found
      ? tr('Cadrez la feuille', 'Frame the page')
      : det.waiting
        ? tr('Tournez la page', 'Turn the page')
        : auto ? tr('Ne bougez plus…', 'Hold still…') : tr('Document détecté', 'Document detected');
  const bon = det.found && !det.waiting;

  const derniere = b.pages[b.pages.length - 1];

  // Aperçu exactement au format de la photo (3:4) sur toute la largeur : ni rognage ni bandes noires.
  // Les commandes vont au-dessus et en dessous ; si l'écran est trop court, le panneau du bas
  // repasse par-dessus l'aperçu avec un dégradé.
  const hautHauteur = ins.top + 8 + 44 + 12;
  const camHauteur = width * 4 / 3;
  const place = height - hautHauteur - camHauteur;
  const basSurApercu = place < ins.bottom + 190;

  if (autorise === false) {
    return (
      <View style={[s.plein, s.centre, { padding: 30 }]}>
        <Ionicons name="camera-outline" size={48} color={c.accent} />
        <T v="sous" style={{ textAlign: 'center' }}>{tr("Accès à l'appareil photo", 'Camera access')}</T>
        <T v="petit" style={{ textAlign: 'center', fontSize: 15 }}>{tr('PixelScan en a besoin pour scanner. Rien ne quitte le téléphone.', 'PixelScan needs it to scan. Nothing leaves the phone.')}</T>
        <Bouton texte={tr('Autoriser', 'Allow')} onPress={() => Scanner.requestPermission().then((r) => setAutorise(r.granted))} style={{ alignSelf: 'stretch', marginTop: 10 }} />
      </View>
    );
  }

  return (
    <View style={s.plein}>
      <View style={[s.haut, { paddingTop: ins.top + 8, height: hautHauteur }]}>
        <Rond nom="close" variante="verre" onPress={quitter} />
        <View style={[s.consigne, bon && { backgroundColor: 'rgba(124,243,208,0.18)', borderColor: 'rgba(124,243,208,0.5)' }]}>
          <View style={[s.point, { backgroundColor: bon ? c.menthe : c.doux }]} />
          <T style={s.consigneTexte}>{consigne}</T>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable onPress={() => setAuto((a) => !a)} style={[s.auto, auto && { borderColor: 'rgba(124,243,208,0.5)' }]}>
            <Ionicons name={auto ? 'flash-outline' : 'hand-left-outline'} size={15} color={auto ? c.menthe : c.texte} />
            <T style={s.autoTexte}>{auto ? tr('Auto', 'Auto') : tr('Manuel', 'Manual')}</T>
          </Pressable>
          <Rond nom={torche ? 'bulb' : 'bulb-outline'} variante="verre" onPress={() => setTorche((t) => !t)} couleur={torche ? c.menthe : c.texte} />
        </View>
      </View>

      <View style={[s.camera, { height: camHauteur }]}>
        {autorise && (
          <ScannerView
            ref={ref}
            style={StyleSheet.absoluteFill}
            torch={torche}
            autoCapture={auto}
            onDetection={(e) => setDet(e.nativeEvent)}
            onCapture={(e) => surPrise(e.nativeEvent)}
          />
        )}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#fff', opacity: flash }]} />
      </View>

      <LinearGradient
        colors={basSurApercu ? ['rgba(11,12,16,0)', c.fond] : [c.fond, c.fond]}
        style={[s.bas, basSurApercu ? s.basSurApercu : { flex: 1 }, { paddingBottom: ins.bottom + 16 }]}
      >
        <View style={s.modes}>
          {([['doc', tr('Document', 'Document')], ['carte', tr("Carte d'identité", 'ID card')]] as const).map(([m, libelle]) => {
            const actif = (m === 'carte') === carte;
            return (
              <Pressable
                key={m}
                disabled={b.pages.length > 0}
                onPress={() => setBrouillon((x) => ({ ...x, carte: m === 'carte' }))}
                style={[s.mode, actif && s.modeActif, !actif && b.pages.length > 0 && { opacity: 0.35 }]}
              >
                <T style={[s.modeTexte, actif && { color: c.fond }]}>{libelle}</T>
              </Pressable>
            );
          })}
        </View>
        <View style={s.ligne}>
          <Pressable
            style={[s.cote, carte && { opacity: 0 }]}
            disabled={carte}
            onPress={() => setImporter(true)}
            accessibilityRole="button"
            accessibilityLabel={tr('Importer des photos ou des fichiers', 'Import photos or files')}
          >
            <View style={s.galerie}><Ionicons name="images-outline" size={24} color={c.texte} /></View>
          </Pressable>
          <Pressable onPress={() => ref.current?.capture()} style={({ pressed }) => [s.declencheur, pressed && { transform: [{ scale: 0.94 }] }]}>
            <View style={[s.declencheurInterieur, bon && { backgroundColor: c.menthe }]} />
          </Pressable>
          <View style={s.cote}>
            {derniere ? (
              <Pressable onPress={() => router.replace('/recadrage')}>
                <Animated.View style={{ transform: [{ scale: saut }] }}>
                  <View style={[s.pile, { transform: [{ rotate: '-8deg' }] }]} />
                  <Image source={fichier(derniere.source)} style={s.vignette} contentFit="cover" />
                  <View style={s.compteur}><T style={s.compteurTexte}>{b.pages.length}</T></View>
                </Animated.View>
                <View style={s.suivant}><T style={s.suivantTexte}>{tr('Suivant', 'Next')}</T><Ionicons name="arrow-forward" size={14} color={c.fond} /></View>
              </Pressable>
            ) : null}
          </View>
        </View>
      </LinearGradient>

      <Feuille visible={importer} onFermer={() => setImporter(false)} titre={tr('Importer', 'Import')}>
        <LigneMenu
          icone="images-outline"
          texte={tr('Photos', 'Photos')}
          detail={tr('Depuis la galerie, recadrées comme un scan', 'From the gallery, cropped like a scan')}
          onPress={async () => { setImporter(false); if (await depuisGalerie(b.mode, b.docId, true)) router.replace('/recadrage'); }}
        />
        <LigneMenu
          icone="folder-open-outline"
          texte={tr('Fichiers', 'Files')}
          detail={tr('PDF ou image, depuis Documents, Téléchargements ou Drive', 'PDF or image, from Documents, Downloads or Drive')}
          onPress={importerFichiers}
        />
      </Feuille>
      {attente ? <Attente texte={attente} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  plein: { flex: 1, backgroundColor: c.fond },
  centre: { alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: c.fond },
  haut: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, backgroundColor: c.fond },
  camera: { width: '100%', backgroundColor: '#000', overflow: 'hidden', borderRadius: 18 },
  consigne: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, height: 40, borderRadius: 20,
    backgroundColor: 'rgba(20,22,28,0.6)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
  },
  point: { width: 8, height: 8, borderRadius: 4 },
  consigneTexte: { fontFamily: f.demi, fontSize: 14.5 },
  bas: { justifyContent: 'center', paddingTop: 16, gap: 22 },
  basSurApercu: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 60 },
  modes: { flexDirection: 'row', alignSelf: 'center', backgroundColor: 'rgba(20,22,28,0.6)', borderRadius: 20, padding: 3 },
  mode: { paddingHorizontal: 18, height: 34, borderRadius: 17, justifyContent: 'center' },
  modeActif: { backgroundColor: c.texte },
  modeTexte: { fontFamily: f.demi, fontSize: 13.5 },
  auto: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: 'rgba(20,22,28,0.6)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  autoTexte: { fontFamily: f.demi, fontSize: 13.5 },
  ligne: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  cote: { width: 100, alignItems: 'center' },
  galerie: { width: 54, height: 54, borderRadius: 27, backgroundColor: 'rgba(20,22,28,0.6)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  declencheur: { width: 82, height: 82, borderRadius: 41, borderWidth: 4, borderColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center' },
  declencheurInterieur: { width: 64, height: 64, borderRadius: 32, backgroundColor: c.texte },
  pile: { position: 'absolute', width: 50, height: 66, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.35)' },
  vignette: { width: 50, height: 66, borderRadius: 8, borderWidth: 2, borderColor: c.texte },
  compteur: {
    position: 'absolute', right: -9, top: -9, minWidth: 24, height: 24, borderRadius: 12,
    backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5,
  },
  compteurTexte: { fontFamily: f.gras, fontSize: 12.5 },
  suivant: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: c.menthe, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, marginTop: 8, alignSelf: 'center' },
  suivantTexte: { fontFamily: f.demi, fontSize: 12, color: c.fond },
});
