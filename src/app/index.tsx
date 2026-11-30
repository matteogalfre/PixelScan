import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Animated, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Scanner, ScannerView, type Detection, type Prise, type ScannerViewRef } from '../../modules/scanner';
import { c } from '../theme';

type Page = { brut: string; redresse: string; detectee: boolean; auto: boolean };

/** Étape 1 : le viseur seul, pour juger la détection en direct sur le téléphone. */
export default function Viseur() {
  const haut = useSafeAreaInsets().top;
  const ref = useRef<ScannerViewRef>(null);
  const [autorise, setAutorise] = useState<boolean | null>(null);
  const [torche, setTorche] = useState(false);
  const [auto, setAuto] = useState(true);
  const [det, setDet] = useState<Detection>({ found: false, stable: false });
  const [pages, setPages] = useState<Page[]>([]);
  const [revue, setRevue] = useState(false);
  const flash = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Scanner.requestPermission().then((r) => setAutorise(r.granted));
  }, []);

  const surPrise = async (p: Prise) => {
    if (!p.uri || !p.corners) return;
    flash.setValue(1);
    Animated.timing(flash, { toValue: 0, duration: 250, useNativeDriver: true }).start();
    const w = await Scanner.warp(p.uri, p.corners);
    setPages((ps) => [...ps, { brut: p.uri!, redresse: w.uri, detectee: !!p.detected, auto: !!p.auto }]);
  };

  const consigne = det.capturing
    ? 'Prise…'
    : !det.found
      ? "Placez le document devant l'écran"
      : det.waiting
        ? 'Page suivante'
        : auto
          ? 'Ne bougez plus'
          : 'Document détecté';

  if (autorise === false) {
    return (
      <View style={[s.plein, s.centre]}>
        <Text style={s.texte}>PixelScan a besoin de l'appareil photo.</Text>
        <Pressable onPress={() => Scanner.requestPermission().then((r) => setAutorise(r.granted))} style={s.bouton}>
          <Text style={s.texte}>Autoriser</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={s.plein}>
      <View style={[s.barre, { paddingTop: haut }]}>
        <Pressable hitSlop={12} style={s.icone}>
          <Ionicons name="chevron-back" size={30} color={c.texte} />
        </Pressable>
        <Pressable hitSlop={12} style={s.icone} onPress={() => setTorche((t) => !t)}>
          <MaterialCommunityIcons name={torche ? 'flash' : 'flash-off'} size={28} color={c.texte} />
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable hitSlop={12} style={s.mode} onPress={() => setAuto((a) => !a)}>
          <Text style={s.modeTexte}>{auto ? 'Auto' : 'Manuel'}</Text>
          <MaterialCommunityIcons name="swap-horizontal" size={26} color={c.texte} />
        </Pressable>
      </View>

      <View style={s.plein}>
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
        <View style={s.toast} pointerEvents="none">
          <Text style={s.toastTexte}>{consigne}</Text>
        </View>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#fff', opacity: flash }]} />
      </View>

      <View style={s.bas}>
        <Text style={s.multi}>MULTI</Text>
        <View style={s.ligne}>
          <View style={s.cote} />
          <Pressable onPress={() => ref.current?.capture()} style={({ pressed }) => [s.declencheur, pressed && { opacity: 0.7 }]}>
            <View style={s.declencheurInterieur} />
          </Pressable>
          <View style={s.cote}>
            {pages.length > 0 && (
              <Pressable onPress={() => setRevue(true)} style={s.vignette}>
                <Image source={pages[pages.length - 1].redresse} style={s.vignetteImg} contentFit="cover" />
                <View style={s.compteur}>
                  <Text style={s.compteurTexte}>{pages.length}</Text>
                </View>
              </Pressable>
            )}
          </View>
        </View>
      </View>

      <Modal visible={revue} animationType="slide" onRequestClose={() => setRevue(false)}>
        <View style={[s.plein, { paddingTop: haut }]}>
          <View style={s.barreRevue}>
            <Pressable hitSlop={12} onPress={() => setRevue(false)}>
              <Ionicons name="chevron-back" size={30} color={c.texte} />
            </Pressable>
            <Text style={s.titre}>{pages.length} page{pages.length > 1 ? 's' : ''}</Text>
            <Pressable hitSlop={12} onPress={() => { setPages([]); setRevue(false); }}>
              <Text style={[s.texte, { color: c.bleu }]}>Vider</Text>
            </Pressable>
          </View>
          <FlatList
            data={pages}
            keyExtractor={(p) => p.redresse}
            contentContainerStyle={{ padding: 16, gap: 24 }}
            renderItem={({ item, index }) => (
              <View style={{ gap: 8 }}>
                <Text style={s.legende}>
                  Page {index + 1} · {item.auto ? 'prise auto' : 'bouton'} · {item.detectee ? 'bords trouvés' : 'aucun bord, image entière'}
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Image source={item.brut} style={s.revueImg} contentFit="contain" />
                  <Image source={item.redresse} style={s.revueImg} contentFit="contain" />
                </View>
              </View>
            )}
          />
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  plein: { flex: 1, backgroundColor: c.fond },
  centre: { alignItems: 'center', justifyContent: 'center', gap: 16 },
  texte: { color: c.texte, fontSize: 16 },
  bouton: { backgroundColor: c.bleu, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 12 },
  barre: { backgroundColor: c.barre, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingBottom: 8, gap: 4 },
  icone: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  mode: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 52 },
  modeTexte: { color: c.texte, fontSize: 20 },
  toast: {
    position: 'absolute', top: 40, alignSelf: 'center', backgroundColor: 'rgba(40,40,40,0.9)',
    paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10,
  },
  toastTexte: { color: c.texte, fontSize: 16 },
  bas: { backgroundColor: c.barre, paddingTop: 16, paddingBottom: 28, gap: 14 },
  multi: { color: c.bleu, fontSize: 18, alignSelf: 'center', fontWeight: '500' },
  ligne: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  cote: { width: 80, alignItems: 'center' },
  declencheur: { width: 84, height: 84, borderRadius: 42, borderWidth: 4, borderColor: c.texte, alignItems: 'center', justifyContent: 'center' },
  declencheurInterieur: { width: 68, height: 68, borderRadius: 34, backgroundColor: c.texte },
  vignette: { width: 56, height: 72 },
  vignetteImg: { width: 56, height: 72, borderRadius: 4, borderWidth: 2, borderColor: c.texte },
  compteur: {
    position: 'absolute', right: -10, top: -10, minWidth: 24, height: 24, borderRadius: 12,
    backgroundColor: c.bleu, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4,
  },
  compteurTexte: { color: c.texte, fontSize: 13, fontWeight: '700' },
  barreRevue: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12 },
  titre: { color: c.texte, fontSize: 18, fontWeight: '600' },
  legende: { color: c.gris, fontSize: 13 },
  revueImg: { flex: 1, aspectRatio: 0.75, backgroundColor: c.carte, borderRadius: 4 },
});
