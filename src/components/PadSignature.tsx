import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, PanResponder, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cheminTrait, enregistrerSignature, useSignature, type Signature } from '../lib/signature';
import { c, f, r } from '../theme';
import { Bouton, T } from './ui';
import { tr } from '../lib/i18n';

const ENCRE = '#101828';
const EPAISSEUR = 3.2;

/** Signez une fois du doigt : la signature est recadrée au plus juste puis gardée dans l'app. */
export function PadSignature({ visible, onFini, onFermer }: { visible: boolean; onFini: (s: Signature) => void; onFermer: () => void }) {
  const ins = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const lw = width - 32;
  const lh = lw / 2.2;
  const [traits, setTraits] = useState<number[][]>([]);
  const courant = useRef<number[] | null>(null);
  const [, forcer] = useState(0);
  const existante = useSignature();

  useEffect(() => {
    if (!visible) return;
    setTraits([]);
    const h = BackHandler.addEventListener('hardwareBackPress', () => { onFermer(); return true; });
    return () => h.remove();
  }, [visible]);

  const geste = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      courant.current = [e.nativeEvent.locationX, e.nativeEvent.locationY];
      forcer((n) => n + 1);
    },
    onPanResponderMove: (e) => {
      const t = courant.current;
      if (!t) return;
      const x = e.nativeEvent.locationX, y = e.nativeEvent.locationY;
      if (Math.hypot(x - t[t.length - 2], y - t[t.length - 1]) < 1.5) return;
      t.push(x, y);
      forcer((n) => n + 1);
    },
    onPanResponderRelease: () => {
      const t = courant.current;
      courant.current = null;
      if (t) setTraits((l) => [...l, t]);
    },
  }), []);

  if (!visible) return null;

  const tous = courant.current ? [...traits, courant.current] : traits;

  const enregistrer = async () => {
    if (traits.length === 0) return;
    // cadre serré autour du tracé, avec une petite marge
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const t of traits) for (let k = 0; k < t.length; k += 2) {
      x0 = Math.min(x0, t[k]); x1 = Math.max(x1, t[k]); y0 = Math.min(y0, t[k + 1]); y1 = Math.max(y1, t[k + 1]);
    }
    const m = EPAISSEUR * 2;
    x0 -= m; y0 -= m; x1 += m; y1 += m;
    const bw = Math.max(1, x1 - x0);
    const s: Signature = {
      traits: traits.map((t) => t.map((v, k) => (k % 2 === 0 ? (v - x0) / bw : (v - y0) / bw))),
      ratio: (y1 - y0) / bw,
      epaisseur: EPAISSEUR / bw,
    };
    await enregistrerSignature(s);
    onFini(s);
  };

  return (
    <View style={[StyleSheet.absoluteFill, s.fond, { paddingTop: ins.top + 24, paddingBottom: ins.bottom + 20 }]}>
      <T v="titre" style={{ fontSize: 26 }}>{tr('Votre signature', 'Your signature')}</T>
      <T v="petit" style={{ fontSize: 15, marginTop: 6 }}>{tr('Signez du doigt dans le cadre. Elle sera gardée pour les prochaines fois, sur ce téléphone seulement.', 'Sign with your finger inside the frame. It is kept for next time, on this phone only.')}</T>
      <View style={[s.feuille, { width: lw, height: lh }]} {...geste.panHandlers}>
        <Svg width={lw} height={lh} pointerEvents="none">
          <Line x1={24} y1={lh * 0.72} x2={lw - 24} y2={lh * 0.72} stroke="#C9CED8" strokeWidth={1.5} strokeDasharray="6 6" />
          {tous.map((t, i) => (
            <Path key={i} d={cheminTrait(t, 1)} stroke={ENCRE} strokeWidth={EPAISSEUR} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          ))}
        </Svg>
        {tous.length === 0 && <T style={s.indice}>{tr('Signez ici', 'Sign here')}</T>}
      </View>
      <View style={{ flex: 1 }} />
      <View style={s.actions}>
        <Bouton texte={tr('Effacer', 'Clear')} icone="refresh" variante="secondaire" onPress={() => setTraits([])} style={{ flex: 1 }} />
        <Bouton texte={tr('Enregistrer', 'Save')} icone="checkmark" onPress={enregistrer} style={{ flex: 1.3, opacity: traits.length ? 1 : 0.5 }} />
      </View>
      <Bouton texte={tr('Annuler', 'Cancel')} variante="secondaire" compact onPress={onFermer} style={{ marginTop: 10 }} />
      {existante && (
        <Bouton
          texte={tr('Supprimer ma signature', 'Delete my signature')}
          icone="trash-outline"
          variante="danger"
          compact
          onPress={async () => { await enregistrerSignature(null); onFermer(); }}
          style={{ marginTop: 10 }}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  fond: { backgroundColor: c.fond, paddingHorizontal: 16, zIndex: 60, elevation: 60 },
  feuille: { marginTop: 28, backgroundColor: '#FFFFFF', borderRadius: r.grand, overflow: 'hidden' },
  indice: { position: 'absolute', left: 28, top: '45%', color: '#B4BAC6', fontFamily: f.moyen, fontSize: 18 },
  actions: { flexDirection: 'row', gap: 12 },
});
