import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { fichier } from '../lib/docs';

/** Ce qu'affiche une case : une page de document ou une page de PDF. */
export type Tuile = { id: string; miniature: string; rotation?: number };
import { c, f, r } from '../theme';
import { T } from './ui';
import { tr } from '../lib/i18n';

const MARGE = 20;
const ECART = 14;

/**
 * Grille des pages d'un document. Appui court : ouvrir la page.
 * Appui long : la page se soulève et suit le doigt ; on la lâche à sa nouvelle place.
 */
export function GrillePages<P extends Tuile>({ pages, onOuvrir, onAjouter, onReordonner, basDePage, selection, colonnes = 2, onGlisse }: {
  pages: P[];
  onOuvrir: (p: P) => void;
  onAjouter?: () => void;
  onReordonner: (ordre: P[]) => void;
  basDePage: number;
  /** Pages cochées (outil « Organiser ») : coche affichée sur la case. */
  selection?: Set<string>;
  colonnes?: number;
  /** Prévient le parent qu'un glisser commence / finit (pour figer son propre défilement). */
  onGlisse?: (enCours: boolean) => void;
}) {
  type Page = P;
  const COLS = colonnes;
  const { width } = useWindowDimensions();
  const tw = (width - 2 * MARGE - (COLS - 1) * ECART) / COLS;
  const th = tw * 1.35;
  const [ordre, setOrdre] = useState(pages);
  const [glisse, setGlisse] = useState<{ page: Page; x: number; y: number } | null>(null);
  const [cible, setCible] = useState(-1);
  const conteneur = useRef<View>(null);
  const ref = useRef({ glisse: null as null | { page: Page; dx: number; dy: number }, origine: { x: 0, y: 0 }, defil: 0, n: 0, cible: -1 });
  ref.current.n = ordre.length;

  useEffect(() => { if (!ref.current.glisse) setOrdre(pages); }, [pages]);

  const position = (i: number) => ({ x: MARGE + (i % COLS) * (tw + ECART), y: 8 + Math.floor(i / COLS) * (th + ECART) });
  const indexSous = (cx: number, cy: number) => {
    const col = Math.max(0, Math.min(COLS - 1, Math.floor((cx - MARGE + ECART / 2) / (tw + ECART))));
    const lig = Math.max(0, Math.floor((cy - 8 + ECART / 2) / (th + ECART)));
    return Math.max(0, Math.min(ref.current.n - 1, lig * COLS + col));
  };

  const deposer = () => {
    const g = ref.current.glisse;
    ref.current.glisse = null;
    if (g && ref.current.cible >= 0) {
      const sans = ordre.filter((p) => p.id !== g.page.id);
      sans.splice(ref.current.cible, 0, g.page);
      setOrdre(sans);
      if (sans.some((p, i) => p.id !== ordre[i].id)) onReordonner(sans);
    }
    setGlisse(null);
    setCible(-1);
    onGlisse?.(false);
  };

  // Événements tactiles bruts : ils arrivent même quand le ScrollView ou le Pressable
  // gardent la main sur le geste, ce qui n'est pas le cas d'un PanResponder parent.
  const bouger = (pageX: number, pageY: number) => {
    const g = ref.current.glisse;
    if (!g) return;
    const cx = pageX - ref.current.origine.x;
    const cy = pageY - ref.current.origine.y + ref.current.defil;
    const k = indexSous(cx, cy);
    if (k !== ref.current.cible) Haptics.selectionAsync().catch(() => {});
    ref.current.cible = k;
    setCible(k);
    setGlisse({ page: g.page, x: cx - g.dx, y: cy - g.dy - ref.current.defil });
  };

  const commencer = (p: Page, i: number, locX: number, locY: number) => {
    if (ordre.length < 2) return;
    conteneur.current?.measureInWindow((x, y) => { ref.current.origine = { x, y }; });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onGlisse?.(true);
    const pos = position(i);
    ref.current.glisse = { page: p, dx: locX, dy: locY };
    ref.current.cible = i;
    setCible(i);
    setGlisse({ page: p, x: pos.x, y: pos.y - ref.current.defil });
  };

  // Ordre d'aperçu pendant le glisser : la page tenue est insérée à sa cible.
  // Toutes les cases restent montées (mêmes clés) : si la case touchée disparaissait,
  // Android perdrait la cible du doigt et plus aucun mouvement n'arriverait.
  const apercu = glisse
    ? (() => { const l = ordre.filter((p) => p.id !== glisse.page.id); l.splice(Math.max(0, cible), 0, glisse.page); return l; })()
    : ordre;
  const lignes = Math.ceil((ordre.length + (onAjouter ? 1 : 0)) / COLS);
  const ajout = position(ordre.length);

  return (
    <View
      ref={conteneur}
      style={{ flex: 1 }}
      collapsable={false}
      onLayout={() => conteneur.current?.measureInWindow((x, y) => { ref.current.origine = { x, y }; })}
      onTouchMove={(e) => bouger(e.nativeEvent.pageX, e.nativeEvent.pageY)}
      onTouchEnd={() => ref.current.glisse && deposer()}
      onTouchCancel={() => ref.current.glisse && deposer()}
    >
      <ScrollView
        scrollEnabled={!glisse}
        onScroll={(e) => { ref.current.defil = e.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={16}
        contentContainerStyle={{ height: 8 + lignes * th + (lignes - 1) * ECART + basDePage }}
      >
        {glisse && cible >= 0 && (
          <View style={[s.trou, { left: position(cible).x, top: position(cible).y, width: tw, height: th }]} />
        )}
        {ordre.map((p, n) => {
          const tenue = glisse?.page.id === p.id;
          const pos = tenue ? { x: glisse!.x, y: glisse!.y + ref.current.defil } : position(apercu.findIndex((x) => x.id === p.id));
          const i = apercu.findIndex((x) => x.id === p.id);
          return (
            <Pressable
              key={p.id}
              delayLongPress={220}
              onPress={() => onOuvrir(p)}
              onLongPress={(e) => commencer(p, n, e.nativeEvent.locationX, e.nativeEvent.locationY)}
              style={({ pressed }) => [
                s.case, { left: pos.x, top: pos.y, width: tw, height: th },
                selection?.has(p.id) && { borderColor: c.menthe, borderWidth: 2 },
                tenue && s.flottante, pressed && !tenue && { opacity: 0.85 },
              ]}
            >
              <Image
                source={fichier(p.miniature)}
                style={[StyleSheet.absoluteFill, p.rotation ? { transform: [{ rotate: `${p.rotation}deg` }] } : null]}
                contentFit="contain"
                transition={120}
              />
              <View style={[s.numero, tenue && { backgroundColor: c.accent }]}><T style={s.numeroTexte}>{(glisse ? i : n) + 1}</T></View>
              {selection?.has(p.id) && (
                <View style={s.coche}><Ionicons name="checkmark" size={16} color={c.fond} /></View>
              )}
            </Pressable>
          );
        })}
        {!glisse && onAjouter && (
          <Pressable onPress={onAjouter} style={({ pressed }) => [s.ajout, { left: ajout.x, top: ajout.y, width: tw, height: th }, pressed && { opacity: 0.7 }]}>
            <View style={s.ajoutRond}><Ionicons name="add" size={28} color={c.texte} /></View>
            <T v="petit" style={{ textAlign: 'center', color: c.doux }}>{tr('Ajouter des pages', 'Add pages')}</T>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  case: { position: 'absolute', backgroundColor: c.surface2, borderRadius: r.moyen, overflow: 'hidden', borderWidth: 1, borderColor: c.ligne },
  flottante: { borderColor: c.menthe, borderWidth: 2, transform: [{ scale: 1.06 }, { rotate: '-2deg' }], elevation: 16, opacity: 0.95 },
  trou: { position: 'absolute', borderRadius: r.moyen, borderWidth: 2, borderStyle: 'dashed', borderColor: c.menthe, backgroundColor: 'rgba(124,243,208,0.08)' },
  coche: { position: 'absolute', right: 8, top: 8, width: 26, height: 26, borderRadius: 13, backgroundColor: c.menthe, alignItems: 'center', justifyContent: 'center' },
  numero: { position: 'absolute', left: 8, bottom: 8, minWidth: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(11,12,16,0.8)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  numeroTexte: { fontFamily: f.demi, fontSize: 13 },
  ajout: { position: 'absolute', borderRadius: r.moyen, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.pale, alignItems: 'center', justifyContent: 'center', gap: 10 },
  ajoutRond: { width: 52, height: 52, borderRadius: 26, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' },
});
