import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T } from './ui';
import { c, f, r } from '../theme';

/** Message en bas de l'écran avec une action (« Annuler »), qui disparaît tout seul. */
type Annonce = { id: number; texte: string; action?: { libelle: string; faire: () => void }; duree: number };

let courante: Annonce | null = null;
let n = 0;
const abonnes = new Set<() => void>();
const notifier = () => abonnes.forEach((f) => f());

export function annoncer(texte: string, action?: Annonce['action'], duree = 6000) {
  courante = { id: ++n, texte, action, duree };
  notifier();
}

const fermer = (id: number) => {
  if (courante?.id !== id) return;
  courante = null;
  notifier();
};

/** À placer une fois, au-dessus de toute l'app. */
export function Bandeau() {
  const a = useSyncExternalStore((f) => { abonnes.add(f); return () => { abonnes.delete(f); }; }, () => courante);
  const bas = useSafeAreaInsets().bottom;
  const apparition = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!a) return;
    apparition.setValue(0);
    Animated.timing(apparition, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    const t = setTimeout(() => fermer(a.id), a.duree);
    return () => clearTimeout(t);
  }, [a?.id]);

  if (!a) return null;
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end', paddingBottom: bas + 96, paddingHorizontal: 14 }]}>
      <Animated.View
        accessibilityLiveRegion="polite"
        style={[s.boite, { opacity: apparition, transform: [{ translateY: apparition.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }] }]}
      >
        <T style={s.texte} numberOfLines={2}>{a.texte}</T>
        {a.action && (
          <Pressable
            onPress={() => { fermer(a.id); a.action!.faire(); }}
            hitSlop={10}
            style={({ pressed }) => [s.action, pressed && { opacity: 0.6 }]}
            accessibilityRole="button"
          >
            <T style={s.actionTexte}>{a.action.libelle}</T>
          </Pressable>
        )}
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  boite: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.surface2, borderRadius: r.moyen, paddingLeft: 18, paddingRight: 8, minHeight: 54, borderWidth: 1, borderColor: c.ligne, elevation: 12 },
  texte: { flex: 1, fontFamily: f.moyen, fontSize: 15 },
  action: { paddingHorizontal: 12, paddingVertical: 10 },
  actionTexte: { fontFamily: f.demi, fontSize: 15, color: c.menthe },
});
