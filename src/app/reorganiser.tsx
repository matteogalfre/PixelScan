import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bouton, Entete, T } from '../components/ui';
import { fichier, majDoc, useDoc, type Page } from '../lib/docs';
import { c, f, r } from '../theme';

const COLS = 3;
const MARGE = 20;
const ECART = 12;

/** Réordonner les pages : appui long sur une page, puis glisser. */
export default function Reorganiser() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const doc = useDoc(id);
  const ins = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [ordre, setOrdre] = useState<Page[]>(doc?.pages ?? []);
  const [glisse, setGlisse] = useState<{ page: Page; x: number; y: number } | null>(null);
  const [cible, setCible] = useState(-1);
  const [modifie, setModifie] = useState(false);

  const tw = (width - 2 * MARGE - (COLS - 1) * ECART) / COLS;
  const th = tw * 1.35;

  // état lu par le geste (créé une fois)
  const ref = useRef({ glisse: null as null | { page: Page; dx: number; dy: number }, origine: { x: 0, y: 0 }, defil: 0, n: 0, cible: -1 });
  ref.current.n = ordre.length;
  const conteneur = useRef<View>(null);

  useEffect(() => { if (doc && !modifie) setOrdre(doc.pages); }, [doc?.pages]);

  const position = (i: number) => ({ x: MARGE + (i % COLS) * (tw + ECART), y: MARGE + Math.floor(i / COLS) * (th + ECART) });

  const indexSous = (cx: number, cy: number) => {
    const col = Math.max(0, Math.min(COLS - 1, Math.floor((cx - MARGE + ECART / 2) / (tw + ECART))));
    const lig = Math.max(0, Math.floor((cy - MARGE + ECART / 2) / (th + ECART)));
    return Math.max(0, Math.min(ref.current.n - 1, lig * COLS + col));
  };

  const geste = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponderCapture: () => false,
    onMoveShouldSetPanResponderCapture: () => ref.current.glisse !== null,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (e) => {
      const g = ref.current.glisse;
      if (!g) return;
      const cx = e.nativeEvent.pageX - ref.current.origine.x;
      const cy = e.nativeEvent.pageY - ref.current.origine.y + ref.current.defil;
      const k = indexSous(cx, cy);
      ref.current.cible = k;
      setCible(k);
      setGlisse({ page: g.page, x: cx - g.dx, y: cy - g.dy - ref.current.defil });
    },
    onPanResponderRelease: () => deposer(),
    onPanResponderTerminate: () => deposer(),
  }), [tw, th]);

  const deposer = () => {
    const g = ref.current.glisse;
    ref.current.glisse = null;
    if (g && ref.current.cible >= 0) {
      setOrdre((o) => {
        const sans = o.filter((p) => p.id !== g.page.id);
        sans.splice(ref.current.cible, 0, g.page);
        return sans;
      });
      setModifie(true);
    }
    setGlisse(null);
    setCible(-1);
  };

  const commencer = (p: Page, i: number, locX: number, locY: number) => {
    conteneur.current?.measureInWindow((x, y) => {
      ref.current.origine = { x, y };
    });
    const pos = position(i);
    ref.current.glisse = { page: p, dx: locX, dy: locY };
    ref.current.cible = i;
    setCible(i);
    setGlisse({ page: p, x: pos.x, y: pos.y - ref.current.defil });
  };

  if (!doc) return <View style={s.plein} />;

  // ordre affiché : la page tenue est retirée et un emplacement vide marque où elle tombera
  const affiche: (Page | null)[] = glisse
    ? (() => { const sans = ordre.filter((p) => p.id !== glisse.page.id); const l: (Page | null)[] = [...sans]; l.splice(Math.max(0, cible), 0, null); return l; })()
    : ordre;
  const lignes = Math.ceil(affiche.length / COLS);

  const enregistrer = async () => {
    await majDoc(doc.id, (d) => ({ ...d, pages: ordre }));
    router.back();
  };

  return (
    <View style={s.plein}>
      <Entete icone="close" onRetour={() => router.back()} titre="Réorganiser" sousTitre="Appui long sur une page, puis glissez-la" />
      <View ref={conteneur} style={s.plein} collapsable={false} {...geste.panHandlers}>
        <ScrollView
          scrollEnabled={!glisse}
          onScroll={(e) => { ref.current.defil = e.nativeEvent.contentOffset.y; }}
          scrollEventThrottle={16}
          contentContainerStyle={{ height: MARGE * 2 + lignes * th + (lignes - 1) * ECART + 120 }}
        >
          {affiche.map((p, i) => {
            const pos = position(i);
            if (!p) return <View key="trou" style={[s.trou, { left: pos.x, top: pos.y, width: tw, height: th }]} />;
            const n = ordre.findIndex((x) => x.id === p.id);
            return (
              <Pressable
                key={p.id}
                delayLongPress={250}
                onLongPress={(e) => commencer(p, i, e.nativeEvent.locationX, e.nativeEvent.locationY)}
                style={[s.case, { left: pos.x, top: pos.y, width: tw, height: th }]}
              >
                <Image source={fichier(p.miniature)} style={StyleSheet.absoluteFill} contentFit="contain" />
                <View style={s.numero}><T style={s.numeroTexte}>{n + 1}</T></View>
              </Pressable>
            );
          })}
        </ScrollView>
        {glisse && (
          <View pointerEvents="none" style={[s.case, s.flottante, { left: glisse.x, top: glisse.y, width: tw, height: th }]}>
            <Image source={fichier(glisse.page.miniature)} style={StyleSheet.absoluteFill} contentFit="contain" />
            <View style={[s.numero, { backgroundColor: c.accent }]}><T style={s.numeroTexte}>{cible + 1}</T></View>
          </View>
        )}
      </View>
      <View style={[s.bas, { paddingBottom: ins.bottom + 16 }]}>
        <Bouton texte={modifie ? 'Enregistrer le nouvel ordre' : 'Terminé'} icone="checkmark" onPress={modifie ? enregistrer : () => router.back()} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  plein: { flex: 1, backgroundColor: c.fond },
  case: { position: 'absolute', backgroundColor: c.surface2, borderRadius: r.petit, overflow: 'hidden', borderWidth: 1, borderColor: c.ligne },
  flottante: { borderColor: c.menthe, borderWidth: 2, transform: [{ scale: 1.08 }, { rotate: '-3deg' }], elevation: 16, opacity: 0.95 },
  trou: { position: 'absolute', borderRadius: r.petit, borderWidth: 2, borderStyle: 'dashed', borderColor: c.menthe, backgroundColor: 'rgba(124,243,208,0.08)' },
  numero: { position: 'absolute', left: 6, bottom: 6, minWidth: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(11,12,16,0.8)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  numeroTexte: { fontFamily: f.demi, fontSize: 12 },
  bas: { paddingHorizontal: 20, paddingTop: 12, backgroundColor: c.fond, borderTopWidth: 1, borderTopColor: c.ligne },
});
