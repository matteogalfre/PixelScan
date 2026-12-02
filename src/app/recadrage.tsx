import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Path, Polygon } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Scanner, type Coins } from '../../modules/scanner';
import { Bouton, Entete, T, type Icone } from '../components/ui';
import { COINS_PLEINS, setBrouillon, tournerCoins, useBrouillon } from '../lib/brouillon';
import { fichier } from '../lib/docs';
import { CACHE } from '../lib/scan';
import { c, f, r } from '../theme';
import { signaler } from '../lib/erreurs';
import { tr } from '../lib/i18n';

const MARGE = 26; // pour que les poignées au bord restent attrapables
const LOUPE = 128;
const ZOOM = 2.6;

export default function Recadrage() {
  const ins = useSafeAreaInsets();
  const b = useBrouillon();
  const [i, setI] = useState(0);
  const page = b.pages[Math.min(i, b.pages.length - 1)];
  const [zone, setZone] = useState({ w: 0, h: 0 });
  const [coins, setCoins] = useState<Coins>(page?.coins ?? COINS_PLEINS);
  const [prise, setPrise] = useState<{ x: number; y: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const iRef = useRef(i);
  iRef.current = Math.min(i, b.pages.length - 1);

  useEffect(() => { if (b.pages.length === 0) router.back(); }, [b.pages.length]);
  useEffect(() => { if (page) setCoins(page.coins ?? COINS_PLEINS); }, [page?.id, page?.source]);

  const rect = useMemo(() => {
    if (!page || !zone.w || !page.largeur) return { x: 0, y: 0, w: 0, h: 0 };
    const s = Math.min((zone.w - 2 * MARGE) / page.largeur, (zone.h - 2 * MARGE) / page.hauteur);
    const w = page.largeur * s, h = page.hauteur * s;
    return { x: (zone.w - w) / 2, y: (zone.h - h) / 2, w, h };
  }, [zone, page?.largeur, page?.hauteur]);

  const etat = useRef({ poignee: -1, depart: COINS_PLEINS as Coins, rect, coins });
  etat.current.rect = rect;
  etat.current.coins = coins;

  const commettre = (k: Coins) => {
    setBrouillon((x) => ({ ...x, pages: x.pages.map((p, n) => (n === iRef.current ? { ...p, coins: k } : p)) }));
  };

  const pts = [0, 1, 2, 3].map((k) => ({ x: rect.x + coins[k * 2] * rect.w, y: rect.y + coins[k * 2 + 1] * rect.h }));
  const milieux = [0, 1, 2, 3].map((k) => {
    const a = pts[k], z = pts[(k + 1) % 4];
    return { x: (a.x + z.x) / 2, y: (a.y + z.y) / 2 };
  });

  const geste = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (e) => {
      const { locationX: x, locationY: y } = e.nativeEvent;
      const { rect: rr, coins: k } = etat.current;
      const p = [0, 1, 2, 3].map((n) => ({ x: rr.x + k[n * 2] * rr.w, y: rr.y + k[n * 2 + 1] * rr.h }));
      const cand = [...p, ...[0, 1, 2, 3].map((n) => ({ x: (p[n].x + p[(n + 1) % 4].x) / 2, y: (p[n].y + p[(n + 1) % 4].y) / 2 }))];
      let meilleur = -1, d = 56;
      cand.forEach((q, n) => { const dd = Math.hypot(q.x - x, q.y - y); if (dd < d) { d = dd; meilleur = n; } });
      etat.current.poignee = meilleur;
      etat.current.depart = [...k] as Coins;
      if (meilleur >= 0) setPrise(cand[meilleur]);
    },
    onPanResponderMove: (_, g) => {
      const { poignee, depart, rect: rr } = etat.current;
      if (poignee < 0 || !rr.w) return;
      const dx = g.dx / rr.w, dy = g.dy / rr.h;
      const n = [...depart] as Coins;
      const bouger = (k: number) => {
        n[k * 2] = Math.min(1, Math.max(0, depart[k * 2] + dx));
        n[k * 2 + 1] = Math.min(1, Math.max(0, depart[k * 2 + 1] + dy));
      };
      if (poignee < 4) bouger(poignee);
      else { bouger(poignee - 4); bouger((poignee - 3) % 4); }
      setCoins(n);
      etat.current.coins = n;
      if (poignee < 4) setPrise({ x: rr.x + n[poignee * 2] * rr.w, y: rr.y + n[poignee * 2 + 1] * rr.h });
      else {
        const a = poignee - 4, z = (poignee - 3) % 4;
        setPrise({ x: rr.x + ((n[a * 2] + n[z * 2]) / 2) * rr.w, y: rr.y + ((n[a * 2 + 1] + n[z * 2 + 1]) / 2) * rr.h });
      }
    },
    onPanResponderRelease: () => {
      const poignee = etat.current.poignee;
      etat.current.poignee = -1;
      setPrise(null);
      if (poignee >= 0) commettre(etat.current.coins);
    },
    onPanResponderTerminate: () => { etat.current.poignee = -1; setPrise(null); },
  }), []);

  if (!page) return <View style={s.plein} />;

  const tourner = async (sens: 1 | -1) => {
    if (occupe) return;
    setOccupe(true);
    try {
      const dest = `${CACHE}/t_${page.id}_${Date.now().toString(36)}.jpg`;
      await Scanner.tourner(page.source, sens * 90, dest);
      if (page.source.includes('/brouillon/')) Scanner.supprimer(page.source);
      setBrouillon((x) => ({
        ...x,
        pages: x.pages.map((p) => (p.id === page.id ? {
          ...p, source: dest, largeur: p.hauteur, hauteur: p.largeur,
          coins: tournerCoins(coins, sens), detectes: p.detectes ? tournerCoins(p.detectes, sens) : null,
        } : p)),
      }));
    } catch (e) {
      signaler(e);
    } finally {
      setOccupe(false);
    }
  };

  const supprimer = () => {
    if (page.source.includes('/brouillon/')) Scanner.supprimer(page.source);
    setBrouillon((x) => ({ ...x, pages: x.pages.filter((p) => p.id !== page.id) }));
    setI((n) => Math.max(0, Math.min(n, b.pages.length - 2)));
  };

  const plein = coins.every((v, k) => v === COINS_PLEINS[k]);
  const basculer = () => {
    const k = plein ? (page.detectes ?? COINS_PLEINS) : COINS_PLEINS;
    setCoins(k);
    commettre(k);
  };

  // assombrit tout ce qui sort du cadre
  const masque = `M0 0 H${zone.w} V${zone.h} H0 Z M${pts.map((p) => `${p.x} ${p.y}`).join(' L')} Z`;
  const loupeADroite = prise ? prise.x < zone.w / 2 : false;

  return (
    <View style={s.plein}>
      <Entete
        icone="close"
        onRetour={() => router.back()}
        titre={tr('Recadrer', 'Crop')}
        sousTitre={b.pages.length > 1 ? tr(`Page ${i + 1} sur ${b.pages.length}`, `Page ${i + 1} of ${b.pages.length}`) : tr('Glissez les poignées sur les bords', 'Drag the handles to the edges')}
      />
      <View style={s.plein} onLayout={(e: LayoutChangeEvent) => setZone({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {rect.w > 0 && (
          <Image
            source={fichier(page.source)}
            style={{ position: 'absolute', left: rect.x, top: rect.y, width: rect.w, height: rect.h, borderRadius: 4 }}
            contentFit="fill"
          />
        )}
        <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
          <Path d={masque} fill="rgba(11,12,16,0.62)" fillRule="evenodd" />
          <Polygon points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={c.menthe} strokeWidth={2.5} />
          {milieux.map((p, k) => <Circle key={`m${k}`} cx={p.x} cy={p.y} r={8} fill={c.texte} stroke={c.menthe} strokeWidth={2.5} />)}
          {pts.map((p, k) => <Circle key={`c${k}`} cx={p.x} cy={p.y} r={13} fill="rgba(124,243,208,0.25)" stroke={c.menthe} strokeWidth={3} />)}
        </Svg>
        <View style={StyleSheet.absoluteFill} {...geste.panHandlers} />
        {prise && rect.w > 0 && (
          <View pointerEvents="none" style={[s.loupe, loupeADroite ? { right: 16 } : { left: 16 }]}>
            <Image
              source={fichier(page.source)}
              contentFit="fill"
              style={{
                position: 'absolute', width: rect.w * ZOOM, height: rect.h * ZOOM,
                left: LOUPE / 2 - (prise.x - rect.x) * ZOOM, top: LOUPE / 2 - (prise.y - rect.y) * ZOOM,
              }}
            />
            <View style={s.viseurH} />
            <View style={s.viseurV} />
          </View>
        )}
      </View>

      <View style={[s.panneau, { paddingBottom: ins.bottom + 14 }]}>
        {b.pages.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.bande}>
            {b.pages.map((p, n) => (
              <Pressable key={p.id} onPress={() => setI(n)} style={[s.mini, n === i && s.miniActive]}>
                <Image source={fichier(p.source)} style={StyleSheet.absoluteFill} contentFit="cover" />
                <View style={s.miniNum}><T style={s.miniNumTexte}>{n + 1}</T></View>
              </Pressable>
            ))}
          </ScrollView>
        )}
        <View style={s.outils}>
          <Outil icone="refresh-outline" miroir texte={tr('Gauche', 'Left')} onPress={() => tourner(-1)} />
          <Outil icone="refresh-outline" texte={tr('Droite', 'Right')} onPress={() => tourner(1)} />
          <Outil icone={plein ? 'scan-outline' : 'expand-outline'} texte={plein ? tr('Auto', 'Auto') : tr('Tout', 'Full')} onPress={basculer} />
          <Outil icone="trash-outline" texte={tr('Retirer', 'Remove')} onPress={supprimer} danger />
        </View>
        <Bouton texte={tr('Suivant', 'Next')} icone="arrow-forward" onPress={() => router.push('/filtres')} />
      </View>
    </View>
  );
}

function Outil({ icone, texte, onPress, danger, miroir }: { icone: Icone; texte: string; onPress: () => void; danger?: boolean; miroir?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.outil, pressed && { backgroundColor: c.surface2 }]}>
      <Ionicons name={icone} size={22} color={danger ? c.danger : c.texte} style={miroir ? { transform: [{ scaleX: -1 }] } : undefined} />
      <T style={[s.outilTexte, danger && { color: c.danger }]}>{texte}</T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  plein: { flex: 1, backgroundColor: c.fond },
  loupe: {
    position: 'absolute', top: 14, width: LOUPE, height: LOUPE, borderRadius: LOUPE / 2, overflow: 'hidden',
    borderWidth: 3, borderColor: c.menthe, backgroundColor: '#000',
  },
  viseurH: { position: 'absolute', left: LOUPE / 2 - 12, top: LOUPE / 2 - 1, width: 24, height: 2, backgroundColor: c.menthe },
  viseurV: { position: 'absolute', left: LOUPE / 2 - 1, top: LOUPE / 2 - 12, width: 2, height: 24, backgroundColor: c.menthe },
  panneau: { backgroundColor: c.surface, borderTopLeftRadius: r.grand, borderTopRightRadius: r.grand, paddingTop: 16, paddingHorizontal: 16, gap: 14, borderWidth: 1, borderColor: c.ligne, borderBottomWidth: 0 },
  bande: { gap: 10, paddingHorizontal: 2 },
  mini: { width: 46, height: 60, borderRadius: 8, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent', opacity: 0.55 },
  miniActive: { borderColor: c.menthe, opacity: 1 },
  miniNum: { position: 'absolute', right: 2, bottom: 2, backgroundColor: 'rgba(11,12,16,0.8)', borderRadius: 6, paddingHorizontal: 4 },
  miniNumTexte: { fontFamily: f.demi, fontSize: 10 },
  outils: { flexDirection: 'row', gap: 8 },
  outil: { flex: 1, alignItems: 'center', gap: 5, paddingVertical: 10, borderRadius: r.moyen, backgroundColor: c.fond, borderWidth: 1, borderColor: c.ligne },
  outilTexte: { fontFamily: f.moyen, fontSize: 12.5 },
});
