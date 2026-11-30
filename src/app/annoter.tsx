import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PadSignature } from '../components/PadSignature';
import { Attente, Bouton, DemandeNom, Entete, Rond, T, type Icone } from '../components/ui';
import { annoterPage, fichier, fondDePage, nouvelId, RACINE, useDoc, type Annotation } from '../lib/docs';
import { cheminTrait, useSignature, type Signature } from '../lib/signature';
import { c, f, r } from '../theme';

const COULEURS = [{ id: '#101828', nom: 'Noir' }, { id: '#1D3FBF', nom: 'Bleu' }];
type Rect = { x: number; y: number; w: number; h: number };

/** Signer et poser du texte sur les pages d'un document. */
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

  const changer = (f: (l: Annotation[]) => Annotation[]) => {
    modifiees.current.add(page.id);
    setEdits((x) => ({ ...x, [page.id]: f(x[page.id] ?? []) }));
  };
  const maj = (id: string, p: Partial<Annotation>) => changer((l) => l.map((a) => (a.id === id ? { ...a, ...p } : a)));

  const poserSignature = (sig: Signature) => {
    const largeur = 0.38;
    const hauteurNorm = rect.w && rect.h ? (largeur * rect.w * sig.ratio) / rect.h : 0.1;
    const id = nouvelId();
    changer((l) => [...l, { id, type: 'signature', x: 0.55, y: Math.min(0.92 - hauteurNorm, 0.8), largeur, couleur }]);
    setChoisi(id);
  };

  // chaque nouvel élément se pose un cran plus bas que le précédent, jamais l'un sur l'autre
  const emplacement = () => 0.18 + ((elements.length * 0.09) % 0.6);

  const poserTexte = (valeur: string, taille = 0.045) => {
    if (texte?.id) { maj(texte.id, { texte: valeur }); setTexte(null); return; }
    const id = nouvelId();
    changer((l) => [...l, { id, type: 'texte', x: 0.08, y: emplacement(), taille, texte: valeur, couleur }]);
    setChoisi(id);
    setTexte(null);
  };

  const aujourdhui = () => new Date().toLocaleDateString('fr-FR');

  const enregistrer = async () => {
    setEnCours(true);
    try {
      for (const p of doc.pages) {
        if (modifiees.current.has(p.id)) await annoterPage(doc.id, p, edits[p.id] ?? []);
      }
      router.back();
    } finally {
      setEnCours(false);
    }
  };

  const sel = elements.find((a) => a.id === choisi);

  return (
    <View style={s.plein}>
      <Entete
        icone="close"
        onRetour={() => router.back()}
        titre="Signer et annoter"
        sousTitre={doc.pages.length > 1 ? `Page ${i + 1} sur ${doc.pages.length}` : doc.nom}
      >
        {doc.pages.length > 1 && (
          <>
            <Rond nom="chevron-back" variante="plein" disabled={i === 0} onPress={() => { setChoisi(null); setI((n) => n - 1); }} />
            <Rond nom="chevron-forward" variante="plein" disabled={i >= doc.pages.length - 1} onPress={() => { setChoisi(null); setI((n) => n + 1); }} />
          </>
        )}
      </Entete>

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
            signature={signature ?? null}
            choisi={a.id === choisi}
            onChoisir={() => setChoisi(a.id)}
            onChanger={(p) => maj(a.id, p)}
            onEditer={() => a.type === 'texte' && setTexte({ id: a.id, initial: a.texte ?? '' })}
            onSupprimer={() => { changer((l) => l.filter((x) => x.id !== a.id)); setChoisi(null); }}
          />
        ))}
      </Pressable>

      <View style={[s.panneau, { paddingBottom: ins.bottom + 14 }]}>
        {sel ? (
          <T v="petit" style={{ textAlign: 'center' }}>
            {sel.type === 'texte' ? 'Glissez pour déplacer · coin pour agrandir · touchez pour modifier' : 'Glissez pour déplacer · coin pour agrandir'}
          </T>
        ) : (
          <T v="petit" style={{ textAlign: 'center' }}>Ajoutez une signature ou du texte, puis placez-le</T>
        )}
        <View style={s.outils}>
          <Outil
            icone="create-outline"
            texte="Signature"
            onPress={() => (signature ? poserSignature(signature) : setPad('nouveau'))}
            onLongPress={() => setPad('refaire')}
          />
          <Outil icone="text-outline" texte="Texte" onPress={() => setTexte({ initial: '' })} />
          <Outil icone="calendar-outline" texte="Date" onPress={() => poserTexte(aujourdhui(), 0.04)} />
          <Outil icone="checkmark" texte="Coche" onPress={() => poserTexte('✓', 0.06)} />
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
        </View>
        {signature && (
          <Pressable onPress={() => setPad('refaire')} hitSlop={6} style={{ alignSelf: 'center' }}>
            <T v="petit" style={{ color: c.accent }}>Refaire ma signature</T>
          </Pressable>
        )}
        <Bouton texte="Enregistrer" icone="checkmark" onPress={enregistrer} occupe={enCours} />
      </View>

      <DemandeNom
        visible={!!texte}
        titre={texte?.id ? 'Modifier le texte' : 'Ajouter du texte'}
        initial={texte?.initial ?? ''}
        indication="Nom, adresse, mention…"
        icone="text-outline"
        libelle={texte?.id ? 'Modifier' : 'Ajouter'}
        multiligne
        onFermer={() => setTexte(null)}
        onValider={(v) => poserTexte(v)}
      />
      <PadSignature
        visible={!!pad}
        onFermer={() => setPad(null)}
        onFini={(sig) => { const nouveau = pad === 'nouveau'; setPad(null); if (nouveau) poserSignature(sig); }}
      />
      {enCours && <Attente texte="Application sur la page…" />}
    </View>
  );
}

/** Un élément posé : glisser pour déplacer, poignée pour agrandir, croix pour retirer. */
function Element({ a, rect, signature, choisi, onChoisir, onChanger, onEditer, onSupprimer }: {
  a: Annotation; rect: Rect; signature: Signature | null; choisi: boolean;
  onChoisir: () => void; onChanger: (p: Partial<Annotation>) => void; onEditer: () => void; onSupprimer: () => void;
}) {
  const [boite, setBoite] = useState({ w: 0, h: 0 });
  const vivant = useRef({ a, rect, choisi, boite, onChoisir, onChanger, onEditer });
  vivant.current = { a, rect, choisi, boite, onChoisir, onChanger, onEditer };
  const depart = useRef({ x: 0, y: 0, l: 0, t: 0, w: 0 });

  const deplacer = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      const { a: x } = vivant.current;
      depart.current = { x: x.x, y: x.y, l: x.largeur ?? 0, t: x.taille ?? 0, w: 0 };
      if (!vivant.current.choisi) vivant.current.onChoisir();
    },
    onPanResponderMove: (_, g) => {
      const { rect: rr } = vivant.current;
      vivant.current.onChanger({
        x: Math.min(0.98, Math.max(-0.02, depart.current.x + g.dx / rr.w)),
        y: Math.min(0.98, Math.max(-0.02, depart.current.y + g.dy / rr.h)),
      });
    },
    onPanResponderRelease: (_, g) => {
      if (Math.abs(g.dx) < 4 && Math.abs(g.dy) < 4 && vivant.current.choisi) vivant.current.onEditer();
    },
  }), []);

  const agrandir = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      const { a: x, boite: b } = vivant.current;
      depart.current = { x: x.x, y: x.y, l: x.largeur ?? 0, t: x.taille ?? 0, w: b.w };
    },
    onPanResponderMove: (_, g) => {
      const { a: x, rect: rr } = vivant.current;
      if (x.type === 'signature') {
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
  if (a.type === 'signature') {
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
    contenu = <Text style={{ color: a.couleur, fontSize: fs, lineHeight: fs * 1.25, includeFontPadding: false, fontFamily: 'sans-serif' }}>{a.texte}</Text>;
  }

  return (
    <View style={{ position: 'absolute', left, top }} onLayout={(e) => setBoite({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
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
  outils: { flexDirection: 'row', gap: 6 },
  outil: { flex: 1, alignItems: 'center', gap: 5, paddingVertical: 10, borderRadius: r.moyen, backgroundColor: c.fond, borderWidth: 1, borderColor: c.ligne },
  outilTexte: { fontFamily: f.moyen, fontSize: 12 },
  pastille: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c.texte },
});
