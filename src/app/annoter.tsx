import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, PanResponder, Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PadSignature } from '../components/PadSignature';
import { Attente, Bouton, DemandeNom, Entete, Rond, T, type Icone } from '../components/ui';
import { annoterPage, fichier, fondDePage, nouvelId, RACINE, useDoc, type Annotation } from '../lib/docs';
import { ajouterFavori, retirerFavori, useFavoris } from '../lib/favoris';
import { cheminTrait, useSignature, type Signature } from '../lib/signature';
import { c, f, r } from '../theme';
import { locale, tr } from '../lib/i18n';
import { signaler } from '../lib/erreurs';

const POLICES = { sans: 'sans-serif', serif: 'serif', mono: 'monospace' } as const;
const COULEURS = [{ id: '#101828', nom: tr('Noir', 'Black') }, { id: '#1D3FBF', nom: tr('Bleu', 'Blue') }];
/** Caches du caviardage : noir, ou blanc pour effacer sur du papier blanc. */
const CACHES = [{ id: '#000000', nom: tr('Noir', 'Black') }, { id: '#FFFFFF', nom: tr('Blanc', 'White') }];
type Rect = { x: number; y: number; w: number; h: number };

/** Signer, poser du texte et caviarder les pages d'un document. */
export default function Annoter() {
  const { doc: docId, page: pageId } = useLocalSearchParams<{ doc: string; page: string }>();
  const doc = useDoc(docId);
  const ins = useSafeAreaInsets();
  const signature = useSignature();
  const [i, setI] = useState(() => Math.max(0, doc?.pages.findIndex((p) => p.id === pageId) ?? 0));
  const [edits, setEdits] = useState<Record<string, Annotation[]>>(() =>
    Object.fromEntries((doc?.pages ?? []).map((p) => [p.id, p.annotations ?? []])));
  const [fonds, setFonds] = useState<Record<string, string>>({});
  const [dims, setDims] = useState<Record<string, { w: number; h: number }>>({});
  const [zone, setZone] = useState({ w: 0, h: 0 });
  const [choisi, setChoisi] = useState<string | null>(null);
  const [couleur, setCouleur] = useState(COULEURS[0].id);
  const [pad, setPad] = useState<'nouveau' | 'refaire' | null>(null);
  const [texte, setTexte] = useState<{ id?: string; initial: string } | null>(null);
  const [enCours, setEnCours] = useState(false);
  const modifiees = useRef(new Set<string>());
  const sauve = useRef(false);
  const navigation = useNavigation();

  // quitter (croix ou retour du téléphone) avec des modifications non enregistrées : on demande d'abord
  useEffect(() => navigation.addListener('beforeRemove', (e) => {
    if (sauve.current || modifiees.current.size === 0) return;
    e.preventDefault();
    Alert.alert(tr('Abandonner les modifications ?', 'Discard your changes?'), tr('Les signatures et textes ajoutés ne seront pas gardés.', 'The signatures and text you added will not be kept.'), [
      { text: tr('Continuer', 'Keep editing'), style: 'cancel' },
      { text: tr('Abandonner', 'Discard'), style: 'destructive', onPress: () => navigation.dispatch(e.data.action) },
    ]);
  }), [navigation]);
  const [historique, setHistorique] = useState<Record<string, Annotation[]>[]>([]);
  const [garder, setGarder] = useState(false);
  const favoris = useFavoris();
  const boites = useRef<Record<string, { w: number; h: number }>>({});
  // Pincer à deux doigts n'importe où sur la page agrandit l'élément choisi (ou le dernier posé) :
  // utile quand la signature est trop petite pour y poser deux doigts.
  const geste2 = useRef({ cible: undefined as Annotation | undefined, rect: { x: 0, y: 0, w: 0, h: 0 }, maj: (_i: string, _p: Partial<Annotation>, _e?: boolean) => {}, memoriser: () => {}, choisir: (_i: string) => {} });
  const pinceZone = useRef<Pince | null>(null);
  const deuxDoigts = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length >= 2 && !!geste2.current.cible,
    onMoveShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length >= 2 && !!geste2.current.cible,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { pinceZone.current = null; },
    onPanResponderMove: (e) => {
      const doigts = e.nativeEvent.touches;
      const { cible, rect: rr } = geste2.current;
      if (doigts.length < 2 || !cible || !rr.w) return;
      if (!pinceZone.current) {
        const b = boites.current[cible.id] ?? { w: 0, h: 0 };
        pinceZone.current = nouvellePince(doigts, cible, b.w / rr.w, b.h / rr.h);
        geste2.current.memoriser();
        geste2.current.choisir(cible.id);
      }
      geste2.current.maj(cible.id, suivrePince(pinceZone.current, doigts), false);
    },
    onPanResponderRelease: () => { pinceZone.current = null; },
    onPanResponderTerminate: () => { pinceZone.current = null; },
  }), []);

  const page = doc?.pages[Math.min(i, (doc?.pages.length ?? 1) - 1)];
  const elements = page ? edits[page.id] ?? [] : [];

  // fond de page sans annotations, pour les replacer
  useEffect(() => {
    if (!page || fonds[page.id]) return;
    fondDePage(page, `${RACINE}/../brouillon/fond_${page.id}.jpg`).then((u) => setFonds((x) => ({ ...x, [page.id]: u })));
  }, [page?.id]);

  const d = page ? dims[page.id] : undefined;
  const rect: Rect = useMemo(() => {
    if (!d || !zone.w) return { x: 0, y: 0, w: 0, h: 0 };
    const s = Math.min((zone.w - 24) / d.w, (zone.h - 24) / d.h);
    const w = d.w * s, h = d.h * s;
    return { x: (zone.w - w) / 2, y: (zone.h - h) / 2, w, h };
  }, [d, zone]);

  if (!doc || !page) return <View style={s.plein} />;

  /** Photo de l'état avant une action, pour pouvoir l'annuler. */
  const memoriser = () => setHistorique((h) => [...h.slice(-40), edits]);
  const changer = (f: (l: Annotation[]) => Annotation[], enregistre = true) => {
    if (enregistre) memoriser();
    modifiees.current.add(page.id);
    setEdits((x) => ({ ...x, [page.id]: f(x[page.id] ?? []) }));
  };
  const maj = (id: string, p: Partial<Annotation>, enregistre = true) =>
    changer((l) => l.map((a) => (a.id === id ? { ...a, ...p } : a)), enregistre);

  const annuler = () => {
    const avant = historique[historique.length - 1];
    if (!avant) return;
    for (const [id, l] of Object.entries(avant)) if (l !== edits[id]) modifiees.current.add(id);
    setEdits(avant);
    setHistorique((h) => h.slice(0, -1));
    setChoisi(null);
  };

  const poserSignature = (sig: Signature) => {
    const largeur = 0.38;
    const hauteurNorm = rect.w && rect.h ? (largeur * rect.w * sig.ratio) / rect.h : 0.1;
    const id = nouvelId();
    changer((l) => [...l, { id, type: 'signature', x: 0.55, y: Math.min(0.92 - hauteurNorm, 0.8), largeur, couleur, signature: sig }]);
    setChoisi(id);
  };

  // chaque nouvel élément se pose un cran plus bas que le précédent, jamais l'un sur l'autre
  const emplacement = () => 0.18 + ((elements.length * 0.09) % 0.6);

  const poserTexte = (valeur: string, taille = 0.045) => {
    if (garder) { ajouterFavori(valeur); setGarder(false); }
    if (texte?.id) { maj(texte.id, { texte: valeur }); setTexte(null); return; }
    const id = nouvelId();
    changer((l) => [...l, { id, type: 'texte', x: 0.08, y: emplacement(), taille, texte: valeur, couleur }]);
    setChoisi(id);
    setTexte(null);
  };

  const aujourdhui = () => new Date().toLocaleDateString(locale);

  // caviardage : un rectangle opaque à poser sur un IBAN, un numéro… fondu dans la page à l'enregistrement
  const poserMasque = () => {
    const id = nouvelId();
    changer((l) => [...l, { id, type: 'masque', x: 0.3, y: emplacement(), largeur: 0.4, hauteur: 0.04, couleur: CACHES[0].id }]);
    setChoisi(id);
  };

  const enregistrer = async () => {
    setEnCours(true);
    try {
      for (const p of doc.pages) {
        if (modifiees.current.has(p.id)) await annoterPage(doc.id, p, edits[p.id] ?? []);
      }
      sauve.current = true;
      router.back();
    } catch (e) {
      signaler(e, tr("Les annotations n'ont pas pu être enregistrées", 'The annotations could not be saved'));
    } finally {
      setEnCours(false);
    }
  };

  const sel = elements.find((a) => a.id === choisi);
  geste2.current = { cible: sel ?? elements[elements.length - 1], rect, maj, memoriser, choisir: setChoisi };

  return (
    <View style={s.plein}>
      <Entete
        icone="close"
        onRetour={() => router.back()}
        titre={tr('Annoter', 'Annotate')}
        sousTitre={doc.pages.length > 1 ? tr(`Page ${i + 1} sur ${doc.pages.length}`, `Page ${i + 1} of ${doc.pages.length}`) : doc.nom}
      >
        <Rond nom="arrow-undo" variante="plein" disabled={historique.length === 0} onPress={annuler} />
        {doc.pages.length > 1 && (
          <>
            <Rond nom="chevron-back" variante="plein" disabled={i === 0} onPress={() => { setChoisi(null); setI((n) => n - 1); }} />
            <Rond nom="chevron-forward" variante="plein" disabled={i >= doc.pages.length - 1} onPress={() => { setChoisi(null); setI((n) => n + 1); }} />
          </>
        )}
      </Entete>

      <View style={s.plein} {...deuxDoigts.panHandlers}>
      <Pressable style={s.plein} onPress={() => setChoisi(null)} onLayout={(e: LayoutChangeEvent) => setZone({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {fonds[page.id] && (
          <Image
            source={fichier(fonds[page.id])}
            style={rect.w ? { position: 'absolute', left: rect.x, top: rect.y, width: rect.w, height: rect.h } : { width: 1, height: 1, opacity: 0 }}
            contentFit="fill"
            onLoad={(e) => setDims((x) => (x[page.id] ? x : { ...x, [page.id]: { w: e.source.width, h: e.source.height } }))}
          />
        )}
        {rect.w > 0 && elements.map((a) => (
          <Element
            key={a.id}
            a={a}
            rect={rect}
            signature={a.signature ?? signature ?? null}
            choisi={a.id === choisi}
            onChoisir={() => setChoisi(a.id)}
            onDebut={memoriser}
            onChanger={(p) => maj(a.id, p, false)}
            onEditer={() => a.type === 'texte' && setTexte({ id: a.id, initial: a.texte ?? '' })}
            onSupprimer={() => { changer((l) => l.filter((x) => x.id !== a.id)); setChoisi(null); }}
            onBoite={(b) => { boites.current[a.id] = b; }}
          />
        ))}
      </Pressable>
      </View>

      <View style={[s.panneau, { paddingBottom: ins.bottom + 14 }]}>
        {sel?.type === 'texte' ? (
          <View style={s.style}>
            {(['sans', 'serif', 'mono'] as const).map((po) => (
              <Pressable key={po} onPress={() => maj(sel.id, { police: po })} style={[s.puce, (sel.police ?? 'sans') === po && s.puceActive]}>
                <Text style={[s.puceTexte, { fontFamily: POLICES[po] }]}>{po === 'sans' ? tr('Simple', 'Plain') : po === 'serif' ? tr('Classique', 'Classic') : tr('Machine', 'Typewriter')}</Text>
              </Pressable>
            ))}
            <Pressable onPress={() => maj(sel.id, { gras: !sel.gras })} style={[s.puce, sel.gras && s.puceActive]}>
              <Text style={[s.puceTexte, { fontWeight: '700' }]}>{tr('Gras', 'Bold')}</Text>
            </Pressable>
          </View>
        ) : sel?.type === 'masque' ? (
          <T v="petit" style={{ textAlign: 'center' }}>{tr('Glissez pour déplacer · poignée pour la taille. Ce qui est dessous disparaît du fichier.', 'Drag to move · handle to resize. What is underneath is removed from the file.')}</T>
        ) : sel ? (
          <T v="petit" style={{ textAlign: 'center' }}>{tr('Glissez pour déplacer · deux doigts pour agrandir et pivoter', 'Drag to move · two fingers to resize and rotate')}</T>
        ) : (
          <T v="petit" style={{ textAlign: 'center' }}>{tr('Ajoutez une signature ou du texte, puis placez-le', 'Add a signature or text, then place it')}</T>
        )}
        {/* 7 outils : ils défilent plutôt que de rétrécir jusqu'à couper les libellés */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.outils} style={{ marginHorizontal: -16, flexGrow: 0 }}>
          <Outil
            icone="create-outline"
            texte={tr('Signature', 'Signature')}
            onPress={() => (signature ? poserSignature(signature) : setPad('nouveau'))}
            onLongPress={() => setPad('refaire')}
          />
          <Outil icone="text-outline" texte={tr('Texte', 'Text')} onPress={() => setTexte({ initial: '' })} />
          <Outil icone="calendar-outline" texte={tr('Date', 'Date')} onPress={() => poserTexte(aujourdhui(), 0.04)} />
          <Outil icone="checkmark" texte={tr('Coche', 'Check')} onPress={() => poserTexte('✓', 0.06)} />
          <Outil icone="eye-off-outline" texte={tr('Masquer', 'Redact')} onPress={poserMasque} />
          {sel?.type === 'masque' ? (
            <Pressable
              onPress={() => maj(sel.id, { couleur: CACHES[(CACHES.findIndex((x) => x.id === sel.couleur) + 1) % CACHES.length].id })}
              style={s.outil}
            >
              <View style={[s.pastille, { backgroundColor: sel.couleur, borderRadius: 4 }]} />
              <T style={s.outilTexte}>{CACHES.find((x) => x.id === sel.couleur)?.nom}</T>
            </Pressable>
          ) : (
            <Pressable
              onPress={() => {
                const n = COULEURS[(COULEURS.findIndex((x) => x.id === couleur) + 1) % COULEURS.length].id;
                setCouleur(n);
                if (sel) maj(sel.id, { couleur: n });
              }}
              style={s.outil}
            >
              <View style={[s.pastille, { backgroundColor: sel?.couleur ?? couleur }]} />
              <T style={s.outilTexte}>{COULEURS.find((x) => x.id === (sel?.couleur ?? couleur))?.nom}</T>
            </Pressable>
          )}
        </ScrollView>
        {signature && (
          <Pressable onPress={() => setPad('refaire')} hitSlop={6} style={{ alignSelf: 'center' }}>
            <T v="petit" style={{ color: c.accent }}>{tr('Refaire ma signature', 'Redo my signature')}</T>
          </Pressable>
        )}
        <Bouton texte={tr('Enregistrer', 'Save')} icone="checkmark" onPress={enregistrer} occupe={enCours} />
      </View>

      <DemandeNom
        visible={!!texte}
        titre={texte?.id ? tr('Modifier le texte', 'Edit text') : tr('Ajouter du texte', 'Add text')}
        initial={texte?.initial ?? ''}
        indication={tr('Nom, adresse, mention…', 'Name, address, note…')}
        icone="text-outline"
        libelle={texte?.id ? tr('Modifier', 'Update') : tr('Ajouter', 'Add')}
        multiligne
        onFermer={() => { setTexte(null); setGarder(false); }}
        onValider={(v) => poserTexte(v)}
        enPlus={!texte?.id && (
          <View style={{ gap: 10 }}>
            {favoris.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ gap: 8 }}>
                {favoris.map((fv) => (
                  <Pressable key={fv} onPress={() => poserTexte(fv)} onLongPress={() => retirerFavori(fv)} style={s.favori}>
                    <Ionicons name="star" size={13} color={c.menthe} />
                    <T style={s.favoriTexte} numberOfLines={1}>{fv}</T>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            <Pressable onPress={() => setGarder((g) => !g)} style={s.garder}>
              <Ionicons name={garder ? 'star' : 'star-outline'} size={18} color={garder ? c.menthe : c.doux} />
              <T v="petit" style={{ color: garder ? c.texte : c.doux }}>{tr('Garder dans mes textes favoris', 'Keep in my favorite texts')}</T>
            </Pressable>
          </View>
        )}
      />
      <PadSignature
        visible={!!pad}
        onFermer={() => setPad(null)}
        onFini={(sig) => { const nouveau = pad === 'nouveau'; setPad(null); if (nouveau) poserSignature(sig); }}
      />
      {enCours && <Attente texte={tr('Application sur la page…', 'Applying to the page…')} />}
    </View>
  );
}

type Pince = { d0: number; o0: number; a: Annotation; bw: number; bh: number };
type Doigt = { pageX: number; pageY: number };

/** Écart et orientation (degrés) entre deux doigts. */
const ecart = (t: readonly Doigt[]) => Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
const orientation = (t: readonly Doigt[]) => (Math.atan2(t[1].pageY - t[0].pageY, t[1].pageX - t[0].pageX) * 180) / Math.PI;
const nouvellePince = (t: readonly Doigt[], a: Annotation, bw: number, bh: number): Pince =>
  ({ d0: ecart(t), o0: orientation(t), a, bw, bh });
/** Pincer = agrandir ; tourner les deux doigts = pivoter. */
const suivrePince = (p: Pince, t: readonly Doigt[]) => pincer(p, ecart(t) / Math.max(1, p.d0), orientation(t) - p.o0);

/**
 * Agrandit / réduit un élément d'un facteur k en gardant son centre en place.
 * bw, bh : taille de sa boîte au début du geste, en fraction de la page.
 */
function pincer(p: Pince, k: number, dAngle = 0): Partial<Annotation> {
  const borne = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
  const a = p.a;
  let f = k;
  const maj: Partial<Annotation> = {};
  if (a.type === 'masque') {
    const l = borne((a.largeur ?? 0.3) * k, 0.02, 1.04);
    const h = borne((a.hauteur ?? 0.04) * k, 0.008, 1.04);
    return {
      largeur: l, hauteur: h,
      x: borne(a.x + ((a.largeur ?? 0.3) - l) / 2, -0.02, 0.98),
      y: borne(a.y + ((a.hauteur ?? 0.04) - h) / 2, -0.02, 0.98),
    };
  }
  if (a.type === 'signature') {
    const l = borne((a.largeur ?? 0.3) * k, 0.05, 0.95);
    f = l / (a.largeur ?? 0.3);
    maj.largeur = l;
  } else {
    const tl = borne((a.taille ?? 0.04) * k, 0.012, 0.2);
    f = tl / (a.taille ?? 0.04);
    maj.taille = tl;
  }
  const cx = a.x + p.bw / 2, cy = a.y + p.bh / 2;
  maj.x = borne(cx - (p.bw * f) / 2, -0.02, 0.98);
  maj.y = borne(cy - (p.bh * f) / 2, -0.02, 0.98);
  // pivoter ; aimanté à l'horizontale et à la verticale (± 4°) pour remettre droit facilement
  let angle = ((((a.angle ?? 0) + dAngle) % 360) + 540) % 360 - 180;
  for (const droit of [-180, -90, 0, 90, 180]) if (Math.abs(angle - droit) < 4) angle = droit === -180 ? 180 : droit;
  maj.angle = angle;
  return maj;
}

/** Un élément posé : glisser pour déplacer, poignée pour agrandir, croix pour retirer. */
function Element({ a, rect, signature, choisi, onChoisir, onDebut, onChanger, onEditer, onSupprimer, onBoite }: {
  a: Annotation; rect: Rect; signature: Signature | null; choisi: boolean; onDebut: () => void;
  onChoisir: () => void; onChanger: (p: Partial<Annotation>) => void; onEditer: () => void; onSupprimer: () => void;
  onBoite: (b: { w: number; h: number }) => void;
}) {
  const [boite, setBoite] = useState({ w: 0, h: 0 });
  const vivant = useRef({ a, rect, choisi, boite, onChoisir, onChanger, onEditer, onDebut });
  vivant.current = { a, rect, choisi, boite, onChoisir, onChanger, onEditer, onDebut };
  const depart = useRef({ x: 0, y: 0, l: 0, t: 0, w: 0, h: 0, gx: 0, gy: 0 });
  const pince = useRef<Pince | null>(null);
  const aPince = useRef(false);

  // Un doigt : déplacer. Deux doigts : agrandir / réduire (le centre reste en place).
  const deplacer = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      const { a: x } = vivant.current;
      depart.current = { x: x.x, y: x.y, l: x.largeur ?? 0, t: x.taille ?? 0, w: 0, h: x.hauteur ?? 0, gx: 0, gy: 0 };
      pince.current = null; aPince.current = false;
      vivant.current.onDebut();
      if (!vivant.current.choisi) vivant.current.onChoisir();
    },
    onPanResponderMove: (e, g) => {
      const { rect: rr, a: x, boite: b } = vivant.current;
      const doigts = e.nativeEvent.touches;
      if (doigts.length >= 2) {
        if (!pince.current) pince.current = nouvellePince(doigts, x, b.w / rr.w, b.h / rr.h);
        aPince.current = true;
        vivant.current.onChanger(suivrePince(pince.current, doigts));
        return;
      }
      if (pince.current) {
        // retour à un doigt : on repart d'ici, sans saut
        pince.current = null;
        depart.current = { ...depart.current, x: x.x, y: x.y, gx: g.dx, gy: g.dy };
      }
      vivant.current.onChanger({
        x: Math.min(0.98, Math.max(-0.02, depart.current.x + (g.dx - depart.current.gx) / rr.w)),
        y: Math.min(0.98, Math.max(-0.02, depart.current.y + (g.dy - depart.current.gy) / rr.h)),
      });
    },
    onPanResponderRelease: (_, g) => {
      if (!aPince.current && Math.abs(g.dx) < 4 && Math.abs(g.dy) < 4 && vivant.current.choisi) vivant.current.onEditer();
      pince.current = null;
    },
  }), []);

  const agrandir = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      const { a: x, boite: b } = vivant.current;
      depart.current = { x: x.x, y: x.y, l: x.largeur ?? 0, t: x.taille ?? 0, w: b.w, h: x.hauteur ?? 0, gx: 0, gy: 0 };
      vivant.current.onDebut();
    },
    onPanResponderMove: (_, g) => {
      const { a: x, rect: rr } = vivant.current;
      if (x.type === 'masque') {
        vivant.current.onChanger({
          largeur: Math.min(1.04, Math.max(0.02, depart.current.l + g.dx / rr.w)),
          hauteur: Math.min(1.04, Math.max(0.008, depart.current.h + g.dy / rr.h)),
        });
      } else if (x.type === 'signature') {
        vivant.current.onChanger({ largeur: Math.min(0.95, Math.max(0.08, depart.current.l + g.dx / rr.w)) });
      } else {
        const k = Math.max(0.3, (depart.current.w + g.dx) / Math.max(1, depart.current.w));
        vivant.current.onChanger({ taille: Math.min(0.15, Math.max(0.012, depart.current.t * k)) });
      }
    },
  }), []);

  const left = rect.x + a.x * rect.w;
  const top = rect.y + a.y * rect.h;
  let contenu;
  if (a.type === 'masque') {
    contenu = (
      <View
        style={{
          width: (a.largeur ?? 0.3) * rect.w, height: (a.hauteur ?? 0.04) * rect.h, backgroundColor: a.couleur,
          // un cache blanc se voit sur l'écran sombre, pas sur la page : un liseré pour le repérer
          borderWidth: a.couleur === '#FFFFFF' ? StyleSheet.hairlineWidth : 0, borderColor: c.pale,
        }}
      />
    );
  } else if (a.type === 'signature') {
    if (!signature) return null;
    const w = (a.largeur ?? 0.3) * rect.w;
    const h = w * signature.ratio;
    contenu = (
      <Svg width={w} height={h}>
        {signature.traits.map((t, k) => (
          <Path key={k} d={cheminTrait(t, w)} stroke={a.couleur} strokeWidth={signature.epaisseur * w} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        ))}
      </Svg>
    );
  } else {
    const fs = (a.taille ?? 0.03) * rect.w;
    contenu = (
      <Text
        style={{
          color: a.couleur, fontSize: fs, lineHeight: fs * 1.25, includeFontPadding: false,
          fontFamily: POLICES[a.police ?? 'sans'], fontWeight: a.gras ? '700' : '400',
          // même retour à la ligne que le rendu natif : jusqu'au bord droit de la page
          maxWidth: (1 - a.x) * rect.w - rect.w * 0.01,
        }}
      >
        {a.texte}
      </Text>
    );
  }

  return (
    <View
      style={{ position: 'absolute', left, top, transform: [{ rotate: `${a.type === 'masque' ? 0 : a.angle ?? 0}deg` }] }}
      onLayout={(e) => { const b = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }; setBoite(b); onBoite(b); }}
    >
      <View {...deplacer.panHandlers} style={[s.element, choisi && s.elementChoisi]}>{contenu}</View>
      {choisi && (
        <>
          <Pressable onPress={onSupprimer} hitSlop={10} style={[s.poignee, s.croix]}>
            <Ionicons name="close" size={14} color={c.texte} />
          </Pressable>
          <View {...agrandir.panHandlers} hitSlop={12} style={[s.poignee, s.coin]}>
            <Ionicons name="resize" size={13} color={c.fond} />
          </View>
        </>
      )}
    </View>
  );
}

function Outil({ icone, texte, onPress, onLongPress }: { icone: Icone; texte: string; onPress: () => void; onLongPress?: () => void }) {
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} style={({ pressed }) => [s.outil, pressed && { backgroundColor: c.surface2 }]}>
      <Ionicons name={icone} size={22} color={c.texte} />
      <T style={s.outilTexte}>{texte}</T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  plein: { flex: 1, backgroundColor: c.fond },
  element: { padding: 4, borderRadius: 6, borderWidth: 1.5, borderColor: 'transparent', marginLeft: -5.5, marginTop: -5.5 },
  elementChoisi: { borderColor: c.menthe, borderStyle: 'dashed', backgroundColor: 'rgba(124,243,208,0.08)' },
  poignee: { position: 'absolute', width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  croix: { top: -18, right: -18, backgroundColor: c.danger },
  coin: { bottom: -18, right: -18, backgroundColor: c.menthe },
  panneau: { backgroundColor: c.surface, borderTopLeftRadius: r.grand, borderTopRightRadius: r.grand, paddingTop: 14, paddingHorizontal: 16, gap: 12, borderWidth: 1, borderColor: c.ligne, borderBottomWidth: 0 },
  outils: { flexDirection: 'row', gap: 6, paddingHorizontal: 16 },
  outil: { width: 70, alignItems: 'center', gap: 5, paddingVertical: 10, borderRadius: r.moyen, backgroundColor: c.fond, borderWidth: 1, borderColor: c.ligne },
  outilTexte: { fontFamily: f.moyen, fontSize: 12 },
  style: { flexDirection: 'row', gap: 6, justifyContent: 'center' },
  puce: { paddingHorizontal: 12, height: 34, borderRadius: 17, justifyContent: 'center', backgroundColor: c.fond, borderWidth: 1, borderColor: c.ligne },
  puceActive: { borderColor: c.menthe, backgroundColor: 'rgba(124,243,208,0.12)' },
  puceTexte: { color: c.texte, fontSize: 14 },
  favori: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 220, paddingHorizontal: 12, height: 36, borderRadius: 18, backgroundColor: c.fond, borderWidth: 1, borderColor: c.ligne },
  favoriTexte: { fontFamily: f.moyen, fontSize: 14 },
  garder: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pastille: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c.texte },
});
