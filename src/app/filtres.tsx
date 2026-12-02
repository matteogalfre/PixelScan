import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Scanner, type Filtre } from '../../modules/scanner';
import { Attente, Bouton, Curseur, DemandeNom, Entete, Rond, T } from '../components/ui';
import { getBrouillon, setBrouillon, useBrouillon } from '../lib/brouillon';
import {
  creerDoc, fichier, getDoc, majDoc, nomLibre, nomParDefaut, nomPris, nouvelId, RACINE, remplacerPage, rendrePage, type Page,
} from '../lib/docs';
import { CACHE } from '../lib/scan';
import { c, f, r } from '../theme';
import { tr } from '../lib/i18n';
import { ImageZoom } from '../components/ImageZoom';
import { signaler } from '../lib/erreurs';

const FILTRES: { id: Filtre; libelle: string }[] = [
  { id: 'original', libelle: 'Original' },
  { id: 'auto', libelle: 'Auto' },
  { id: 'parfait', libelle: tr('Net N&B', 'Sharp B&W') },
  { id: 'lumiere', libelle: tr('Lumineux', 'Bright') },
];

export default function Filtres() {
  const ins = useSafeAreaInsets();
  const b = useBrouillon();
  const [i, setI] = useState(0);
  const page = b.pages[Math.min(i, b.pages.length - 1)];
  const [apercu, setApercu] = useState<string | null>(null);
  const [calcul, setCalcul] = useState(false);
  const [rate, setRate] = useState(false);
  const [vignettes, setVignettes] = useState<Partial<Record<Filtre, string>>>({});
  const [reglages, setReglages] = useState(false);
  const [nommer, setNommer] = useState(false);
  const [enregistrement, setEnregistrement] = useState(false);
  const jeton = useRef(0);

  useEffect(() => {
    if (!page) return;
    const n = ++jeton.current;
    setCalcul(true);
    const t = setTimeout(async () => {
      const dest = `${CACHE}/a_${page.id}_${n}.jpg`;
      try {
        await Scanner.rendre(page.source, page.coins, b.filtre, b.luminosite, b.contraste, 1400, dest, 85);
        if (n === jeton.current) { setApercu(dest); setRate(false); setCalcul(false); }
      } catch {
        if (n === jeton.current) { setApercu(null); setRate(true); setCalcul(false); }
      }
    }, 100);
    return () => clearTimeout(t);
  }, [page?.id, page?.source, page?.coins, b.filtre, b.luminosite, b.contraste]);

  useEffect(() => {
    if (!page) return;
    let vivant = true;
    (async () => {
      const v: Partial<Record<Filtre, string>> = {};
      for (const x of FILTRES) {
        const dest = `${CACHE}/v_${page.id}_${x.id}_${Date.now().toString(36)}.jpg`;
        const ok = await Scanner.rendre(page.source, page.coins, x.id, 0, 0, 280, dest, 80).then(() => true, () => false);
        if (!vivant) return;
        if (ok) v[x.id] = dest;
        if (vivant) setVignettes({ ...v });
      }
    })();
    return () => { vivant = false; };
  }, [page?.id, page?.source, page?.coins]);

  const regler = useCallback((cle: 'luminosite' | 'contraste') => (v: number) => setBrouillon((x) => ({ ...x, [cle]: v })), []);
  const reglerLum = useCallback(regler('luminosite'), []);
  const reglerCon = useCallback(regler('contraste'), []);

  if (!page) return <View style={s.plein} />;

  const enregistrer = async (nom?: string) => {
    setNommer(false);
    setEnregistrement(true);
    const x = getBrouillon();
    const docId = x.mode === 'nouveau' ? nouvelId() : x.docId!;
    const pages: Page[] = [];
    // les photos du brouillon sont copiées, jamais déplacées : en cas d'échec, le scan reste intact
    const crees: string[] = [];
    const copier = async (src: string, pageId: string) => {
      const dest = await Scanner.copier(src, `${RACINE}/${docId}/s_${pageId}_${Date.now().toString(36)}.jpg`);
      crees.push(dest);
      return dest;
    };
    try {
      if (x.carte && x.pages.length === 2 && x.mode !== 'edition') {
        // recto et verso redressés et filtrés, puis réunis sur une page A4
        const rendus: string[] = [];
        for (const p of x.pages) {
          const dest = `${CACHE}/carte_${p.id}.jpg`;
          await Scanner.rendre(p.source, p.coins, x.filtre, x.luminosite, x.contraste, 2000, dest, 92);
          rendus.push(dest);
        }
        const pageId = nouvelId();
        const compo = await Scanner.composerCarte(rendus[0], rendus[1], `${CACHE}/carte_a4_${pageId}.jpg`);
        const source = await copier(compo, pageId);
        pages.push(await rendrePage(docId, {
          id: pageId, source, largeur: 2480, hauteur: 3508, coins: null, filtre: 'original', luminosite: 0, contraste: 0,
        }));
      } else for (const p of x.pages) {
        const pageId = x.mode === 'edition' ? x.pageId! : p.id;
        const source = await copier(p.source, pageId);
        pages.push(await rendrePage(docId, {
          id: pageId, source, largeur: p.largeur, hauteur: p.hauteur, coins: p.coins,
          filtre: x.filtre, luminosite: x.luminosite, contraste: x.contraste,
          // une retouche garde la signature et les textes déjà posés
          annotations: x.mode === 'edition' ? getDoc(docId)?.pages.find((q) => q.id === x.pageId)?.annotations : undefined,
          rotation: x.mode === 'edition' ? getDoc(docId)?.pages.find((q) => q.id === x.pageId)?.rotation : undefined,
        }));
      }
      if (x.mode === 'nouveau') await creerDoc(nom ?? nomParDefaut(), pages, docId);
      else if (x.mode === 'ajout') await majDoc(docId, (d) => ({ ...d, pages: [...d.pages, ...pages] }));
      else await remplacerPage(docId, pages[0]);
    } catch (e) {
      // rien d'enregistré : on retire ce qui a déjà été écrit et le brouillon reste là pour réessayer
      if (x.mode === 'nouveau') await Scanner.supprimer(`${RACINE}/${docId}`).catch(() => false);
      else await Promise.all([...crees, ...pages.flatMap((q) => [q.rendu, q.miniature])].map((f) => Scanner.supprimer(f).catch(() => false)));
      signaler(e, tr("Le document n'a pas pu être enregistré", 'The document could not be saved'));
      setEnregistrement(false);
      return;
    }
    // index écrit : le brouillon peut partir
    Scanner.supprimer(CACHE);
    setBrouillon((y) => ({ ...y, pages: [] }));
    try {
      if (x.mode === 'nouveau') {
        router.dismissAll();
        router.push({ pathname: '/doc/[id]', params: { id: docId } });
      } else if (x.mode === 'ajout') {
        router.dismissTo({ pathname: '/doc/[id]', params: { id: docId } });
      } else {
        router.dismissTo({ pathname: '/page', params: { doc: docId, page: x.pageId! } });
      }
    } finally {
      setEnregistrement(false);
    }
  };

  const modifie = b.luminosite !== 0 || b.contraste !== 0;

  return (
    <View style={s.plein}>
      <Entete
        onRetour={() => router.back()}
        titre={tr('Rendu', 'Filter')}
        sousTitre={b.mode === 'ajout' ? tr(`Ajout à « ${getDoc(b.docId!)?.nom ?? ''} »`, `Adding to “${getDoc(b.docId!)?.nom ?? ''}”`) : b.pages.length > 1 ? tr(`Page ${i + 1} sur ${b.pages.length} · réglage commun`, `Page ${i + 1} of ${b.pages.length} · shared setting`) : undefined}
      >
        <Rond nom="options-outline" variante={reglages || modifie ? 'plein' : 'nu'} couleur={modifie ? c.menthe : c.texte} onPress={() => setReglages((v) => !v)} />
      </Entete>

      <View style={s.scene}>
        {apercu && <View style={s.apercu}><ImageZoom source={apercu} cle={String(i)} /></View>}
        {rate && !calcul && (
          <View style={s.rate}>
            <Ionicons name="alert-circle-outline" size={28} color={c.doux} />
            <T v="petit" style={{ textAlign: 'center' }}>{tr("Cette page n'a pas pu être affichée. Essayez un autre rendu ou reprenez la photo.", "This page couldn't be shown. Try another filter or retake the photo.")}</T>
          </View>
        )}
        {calcul && <View style={s.calcul}><Ionicons name="sparkles" size={14} color={c.menthe} /><T style={s.calculTexte}>{tr('Rendu…', 'Rendering…')}</T></View>}
        {b.pages.length > 1 && (
          <View style={s.pager}>
            <Rond nom="chevron-back" variante="verre" disabled={i === 0} onPress={() => setI((n) => n - 1)} />
            <View style={s.numero}><T style={s.numeroTexte}>{i + 1} / {b.pages.length}</T></View>
            <Rond nom="chevron-forward" variante="verre" disabled={i >= b.pages.length - 1} onPress={() => setI((n) => n + 1)} />
          </View>
        )}
      </View>

      <View style={[s.panneau, { paddingBottom: ins.bottom + 14 }]}>
        {reglages && (
          <View style={{ gap: 12, paddingHorizontal: 4 }}>
            <Curseur libelle={tr('Luminosité', 'Brightness')} icone="sunny-outline" valeur={b.luminosite} onChange={reglerLum} />
            <Curseur libelle={tr('Contraste', 'Contrast')} icone="contrast-outline" valeur={b.contraste} onChange={reglerCon} />
          </View>
        )}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
          {FILTRES.map((x) => {
            const actif = b.filtre === x.id;
            return (
              <Pressable
                key={x.id}
                onPress={() => setBrouillon((y) => ({ ...y, filtre: x.id }))}
                style={s.filtre}
                accessibilityRole="radio"
                accessibilityLabel={x.libelle}
                accessibilityState={{ selected: actif, checked: actif }}
              >
                <View style={[s.filtreImage, actif && s.filtreActif]}>
                  {vignettes[x.id] && <Image source={fichier(vignettes[x.id]!)} style={StyleSheet.absoluteFill} contentFit="cover" />}
                  {actif && <View style={s.coche}><Ionicons name="checkmark" size={14} color={c.fond} /></View>}
                </View>
                <T style={[s.filtreTexte, actif && { color: c.texte }]}>{x.libelle}</T>
              </Pressable>
            );
          })}
        </ScrollView>
        <Bouton
          texte={b.carte && b.mode !== 'edition' ? tr('Réunir recto et verso', 'Combine front and back') : b.mode === 'nouveau' ? tr('Enregistrer le document', 'Save document') : b.mode === 'ajout' ? (b.pages.length > 1 ? tr(`Ajouter les ${b.pages.length} pages`, `Add the ${b.pages.length} pages`) : tr('Ajouter la page', 'Add the page')) : tr('Appliquer', 'Apply')}
          icone="checkmark"
          onPress={() => (b.mode === 'nouveau' ? setNommer(true) : enregistrer())}
        />
      </View>

      <DemandeNom
        visible={nommer}
        titre={tr('Nom du document', 'Document name')}
        initial={nomLibre(b.carte ? tr("Carte d'identité", 'ID card') : nomParDefaut())}
        verifier={(n) => (nomPris(n) ? tr('Un document porte déjà ce nom', 'A document already has this name') : null)}
        onFermer={() => setNommer(false)}
        onValider={(nom) => enregistrer(nom)}
      />
      {enregistrement && <Attente texte={tr('Enregistrement…', 'Saving…')} />}
    </View>
  );
}

const s = StyleSheet.create({
  plein: { flex: 1, backgroundColor: c.fond },
  scene: { flex: 1, padding: 16 },
  apercu: { flex: 1 },
  rate: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 40 },
  calcul: { position: 'absolute', top: 24, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(20,22,28,0.8)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  calculTexte: { fontFamily: f.moyen, fontSize: 12.5 },
  pager: { position: 'absolute', bottom: 24, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 14 },
  numero: { backgroundColor: 'rgba(20,22,28,0.8)', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8 },
  numeroTexte: { fontFamily: f.demi, fontSize: 14 },
  panneau: { backgroundColor: c.surface, borderTopLeftRadius: r.grand, borderTopRightRadius: r.grand, paddingTop: 18, paddingHorizontal: 16, gap: 16, borderWidth: 1, borderColor: c.ligne, borderBottomWidth: 0 },
  filtre: { alignItems: 'center', gap: 7 },
  filtreImage: { width: 72, height: 92, borderRadius: 14, overflow: 'hidden', backgroundColor: c.surface2, borderWidth: 2, borderColor: c.ligne },
  filtreActif: { borderColor: c.menthe },
  coche: { position: 'absolute', top: 5, right: 5, width: 20, height: 20, borderRadius: 10, backgroundColor: c.menthe, alignItems: 'center', justifyContent: 'center' },
  filtreTexte: { fontFamily: f.moyen, fontSize: 12.5, color: c.doux },
});
