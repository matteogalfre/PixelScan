import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import type { ComponentProps, ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, BackHandler, Modal, PanResponder, Pressable, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { c, degradeAccent, f, r } from '../theme';
import { tr } from '../lib/i18n';

export type Icone = ComponentProps<typeof Ionicons>['name'];

export function T({ children, style, v = 'corps', numberOfLines, onPress, ajuster }: {
  children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number; onPress?: () => void;
  /** Réduit la police pour tenir sur `numberOfLines` lignes au lieu de couper le texte. */
  ajuster?: boolean;
  v?: 'titre' | 'sous' | 'corps' | 'petit' | 'label';
}) {
  return <Text onPress={onPress} numberOfLines={numberOfLines} adjustsFontSizeToFit={ajuster} style={[ts[v], style]}>{children}</Text>;
}

const ts = StyleSheet.create({
  titre: { color: c.texte, fontFamily: f.gras, fontSize: 32, letterSpacing: -0.8 },
  sous: { color: c.texte, fontFamily: f.demi, fontSize: 19, letterSpacing: -0.2 },
  corps: { color: c.texte, fontFamily: f.normal, fontSize: 16 },
  petit: { color: c.doux, fontFamily: f.normal, fontSize: 13 },
  label: { color: c.doux, fontFamily: f.demi, fontSize: 12, letterSpacing: 1.1, textTransform: 'uppercase' },
});

/** Libellés lus par TalkBack pour les boutons qui ne sont qu'une icône. */
const LIBELLES: Partial<Record<string, string>> = {
  'chevron-back': tr('Retour', 'Back'), 'chevron-forward': tr('Suivant', 'Next'), close: tr('Fermer', 'Close'), 'close-circle': tr('Effacer', 'Clear'),
  'ellipsis-horizontal': tr("Plus d'options", 'More options'), 'ellipsis-vertical': tr("Plus d'options", 'More options'),
  'download-outline': tr('Enregistrer', 'Save'), 'share-social-outline': tr('Partager', 'Share'), 'trash-outline': tr('Supprimer', 'Delete'),
  'options-outline': tr('Réglages du rendu', 'Filter settings'), 'arrow-undo': tr('Annuler la dernière action', 'Undo'),
  bulb: tr('Lampe', 'Flashlight'), 'bulb-outline': tr('Lampe', 'Flashlight'), search: tr('Rechercher', 'Search'),
};

/** Bouton rond à icône. `plein` : fond de surface ; `verre` : translucide sur l'image. */
export function Rond({ nom, onPress, taille = 22, style, variante = 'nu', couleur = c.texte, disabled, libelle }: {
  nom: Icone; onPress?: () => void; taille?: number; style?: StyleProp<ViewStyle>;
  variante?: 'nu' | 'plein' | 'verre'; couleur?: string; disabled?: boolean; libelle?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={libelle ?? LIBELLES[nom as string]}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={8}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.rond,
        variante === 'plein' && { backgroundColor: c.surface2 },
        variante === 'verre' && { backgroundColor: 'rgba(20,22,28,0.6)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
        (pressed || disabled) && { opacity: disabled ? 0.35 : 0.6 },
        style,
      ]}
    >
      <Ionicons name={nom} size={taille} color={couleur} />
    </Pressable>
  );
}

/** Bouton pilule. primaire = dégradé de la marque ; secondaire = surface. */
export function Bouton({ texte, onPress, icone, variante = 'primaire', occupe, desactive, style, compact }: {
  texte: string; onPress: () => void; icone?: Icone; variante?: 'primaire' | 'secondaire' | 'danger';
  occupe?: boolean; desactive?: boolean; style?: StyleProp<ViewStyle>; compact?: boolean;
}) {
  const h = compact ? 46 : 56;
  const contenu = occupe ? <ActivityIndicator color={c.texte} /> : (
    <View style={s.boutonContenu}>
      {icone && <Ionicons name={icone} size={compact ? 19 : 21} color={variante === 'danger' ? c.danger : c.texte} />}
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[s.boutonTexte, { flexShrink: 1 }, compact && { fontSize: 15 }, variante === 'danger' && { color: c.danger }]}>{texte}</Text>
    </View>
  );
  return (
    <Pressable
      onPress={onPress}
      disabled={occupe || desactive}
      accessibilityRole="button"
      accessibilityLabel={texte}
      accessibilityState={{ disabled: !!(occupe || desactive), busy: !!occupe }}
      style={({ pressed }) => [{ borderRadius: h / 2, overflow: 'hidden' }, desactive && { opacity: 0.45 }, pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] }, style]}
    >
      {variante === 'primaire' ? (
        <LinearGradient colors={degradeAccent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.bouton, { height: h }]}>{contenu}</LinearGradient>
      ) : (
        <View style={[s.bouton, { height: h, backgroundColor: c.surface2 }]}>{contenu}</View>
      )}
    </Pressable>
  );
}

/** Barre du haut : retour, titre (+ sous-titre), actions. */
export function Entete({ titre, sousTitre, onRetour, onTitre, children, icone = 'chevron-back' }: {
  titre?: string; sousTitre?: string; onRetour?: () => void; onTitre?: () => void; children?: ReactNode; icone?: Icone;
}) {
  const haut = useSafeAreaInsets().top;
  return (
    <View style={[s.entete, { paddingTop: haut + 6 }]}>
      {onRetour && <Rond nom={icone} onPress={onRetour} variante="plein" />}
      <Pressable style={{ flex: 1, paddingHorizontal: 6 }} onPress={onTitre} disabled={!onTitre}>
        {titre ? <T v="sous" numberOfLines={1}>{titre}</T> : null}
        {sousTitre ? <T v="petit" numberOfLines={1}>{sousTitre}</T> : null}
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 8 }}>{children}</View>
    </View>
  );
}

/** Feuille qui monte du bas. */
export function Feuille({ visible, onFermer, titre, children }: { visible: boolean; onFermer: () => void; titre?: string; children: ReactNode }) {
  const bas = useSafeAreaInsets().bottom;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onFermer} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={s.voile} onPress={onFermer}>
        <Pressable style={[s.feuille, { paddingBottom: bas + 18 }]} onPress={() => {}}>
          <View style={s.poignee} />
          {titre ? <T v="sous" style={{ paddingHorizontal: 24, marginBottom: 10 }}>{titre}</T> : null}
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function LigneMenu({ icone, texte, onPress, danger, detail, couleur }: { icone: Icone; texte: string; onPress: () => void; danger?: boolean; detail?: string; couleur?: string }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.ligne, pressed && { backgroundColor: c.surface2 }]}>
      <View style={[s.ligneIcone, danger && { backgroundColor: 'rgba(255,107,107,0.12)' }, couleur && { backgroundColor: `${couleur}26` }]}>
        <Ionicons name={icone} size={20} color={danger ? c.danger : couleur ?? c.texte} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[s.ligneTexte, danger && { color: c.danger }]}>{texte}</Text>
        {detail ? <T v="petit">{detail}</T> : null}
      </View>
    </Pressable>
  );
}

/** Choix segmenté (PDF | Images, qualité…). */
export function Segment<K extends string>({ options, valeur, onChange }: {
  options: { id: K; libelle: string }[]; valeur: K; onChange: (k: K) => void;
}) {
  return (
    <View style={s.segment}>
      {options.map((o) => {
        const actif = o.id === valeur;
        return (
          <Pressable
            key={o.id}
            onPress={() => onChange(o.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected: actif, checked: actif }}
            style={[s.segmentCase, actif && s.segmentActif]}
          >
            <Text style={[s.segmentTexte, actif && { color: c.texte }]}>{o.libelle}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Curseur horizontal -100..100, remis à zéro par un double appui sur l'étiquette. */
export function Curseur({ libelle, icone, valeur, onChange }: { libelle: string; icone: Icone; valeur: number; onChange: (v: number) => void }) {
  const [larg, setLarg] = useState(0);
  const [local, setLocal] = useState(valeur);
  const depart = useRef(0);
  const courant = useRef(valeur);
  courant.current = local;
  const largRef = useRef(0);
  largRef.current = larg;
  useEffect(() => setLocal(valeur), [valeur]);
  const borne = (v: number) => Math.round(Math.max(-100, Math.min(100, v)));
  const geste = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      const v = borne((e.nativeEvent.locationX / Math.max(1, largRef.current)) * 200 - 100);
      depart.current = v; setLocal(v);
    },
    onPanResponderMove: (_, g) => setLocal(borne(depart.current + (g.dx / Math.max(1, largRef.current)) * 200)),
    onPanResponderRelease: (_, g) => onChange(borne(depart.current + (g.dx / Math.max(1, largRef.current)) * 200)),
  }), [onChange]);
  const x = ((local + 100) / 200) * larg;
  const milieu = larg / 2;
  return (
    <View style={s.curseur}>
      <Pressable onPress={() => onChange(0)} style={s.curseurTete}>
        <Ionicons name={icone} size={18} color={c.doux} />
        <Text style={s.curseurLibelle}>{libelle}</Text>
        <Text style={s.curseurValeur}>{local > 0 ? `+${local}` : local}</Text>
      </Pressable>
      <View style={s.piste} onLayout={(e) => setLarg(e.nativeEvent.layout.width)} {...geste.panHandlers}>
        <View style={s.rail} />
        <View style={[s.railActif, { left: Math.min(x, milieu), width: Math.abs(x - milieu) }]} />
        <View style={[s.repere, { left: milieu - 1 }]} />
        <View style={[s.pouce, { left: x - 12 }]} />
      </View>
    </View>
  );
}

/**
 * Demande un texte (nom d'un document, texte à poser sur une page).
 * Volontairement sans <Modal> : sur Android, le clavier ne s'ouvre pas de façon fiable
 * dans une Modal. Une couche posée au-dessus de l'écran le reçoit tout de suite.
 * À placer en dernier enfant de l'écran.
 */
export function DemandeNom({ visible, titre, initial, onValider, onFermer, multiligne, indication, icone = 'document-text-outline', libelle = tr('Valider', 'OK'), enPlus, verifier }: {
  visible: boolean; titre: string; initial: string; onValider: (nom: string) => void; onFermer: () => void;
  multiligne?: boolean; indication?: string; icone?: Icone; libelle?: string; enPlus?: ReactNode;
  /** Rend un message si la valeur n'est pas acceptable (ex. nom déjà pris). */
  verifier?: (valeur: string) => string | null;
}) {
  const [nom, setNom] = useState(initial);
  const champ = useRef<TextInput>(null);
  useEffect(() => {
    if (!visible) return;
    setNom(initial);
    const t = setTimeout(() => {
      champ.current?.focus();
      // tout sélectionner : on tape par-dessus le nom proposé
      if (!multiligne) setTimeout(() => champ.current?.setSelection(0, initial.length), 80);
    }, 60);
    const h = BackHandler.addEventListener('hardwareBackPress', () => { onFermer(); return true; });
    return () => { clearTimeout(t); h.remove(); };
  }, [visible]);
  if (!visible) return null;
  const erreur = nom.trim() ? verifier?.(nom.trim()) ?? null : null;
  const ok = nom.trim().length > 0 && !erreur;
  return (
    <Pressable style={[StyleSheet.absoluteFill, s.voile, { justifyContent: 'flex-start', paddingTop: '20%', paddingHorizontal: 22, zIndex: 50, elevation: 50 }]} onPress={onFermer}>
      <Pressable style={s.boite} onPress={() => {}}>
        <T v="sous">{titre}</T>
        <View style={[s.champCadre, multiligne && { alignItems: 'flex-start', paddingTop: 14 }, erreur && { borderColor: c.danger }]}>
          <Ionicons name={icone} size={20} color={c.doux} />
          <TextInput
            ref={champ}
            value={nom}
            onChangeText={setNom}
            autoFocus
            selectTextOnFocus={!multiligne}
            multiline={multiligne}
            placeholder={indication}
            placeholderTextColor={c.pale}
            style={[s.champ, multiligne && { minHeight: 90, maxHeight: 180, paddingTop: 0, textAlignVertical: 'top' }]}
            selectionColor={c.accent}
            cursorColor={c.accent}
            returnKeyType={multiligne ? 'default' : 'done'}
            onSubmitEditing={() => !multiligne && ok && onValider(nom.trim())}
          />
          {nom.length > 0 && <Rond nom="close-circle" taille={20} couleur={c.pale} onPress={() => setNom('')} style={{ width: 32, height: 32 }} />}
        </View>
        {erreur && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -8 }}>
            <Ionicons name="alert-circle" size={16} color={c.danger} />
            <T v="petit" style={{ color: c.danger }}>{erreur}</T>
          </View>
        )}
        {enPlus}
        <View style={s.boiteActions}>
          <Bouton texte={tr('Annuler', 'Cancel')} variante="secondaire" compact onPress={onFermer} style={{ flex: 1 }} />
          <Bouton texte={libelle} compact onPress={() => ok && onValider(nom.trim())} style={{ flex: 1, opacity: ok ? 1 : 0.5 }} />
        </View>
      </Pressable>
    </Pressable>
  );
}

/** Voile d'attente plein écran. */
export function Attente({ texte }: { texte?: string }) {
  return (
    <View style={[StyleSheet.absoluteFill, s.attente]}>
      <View style={s.attenteBoite}>
        <ActivityIndicator size="large" color={c.menthe} />
        {texte ? <T style={{ marginTop: 14 }}>{texte}</T> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  rond: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  bouton: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22 },
  boutonContenu: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  boutonTexte: { color: c.texte, fontFamily: f.demi, fontSize: 16.5 },
  entete: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingBottom: 10, gap: 6, backgroundColor: c.fond },
  voile: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  feuille: { backgroundColor: c.surface, borderTopLeftRadius: r.grand, borderTopRightRadius: r.grand, paddingTop: 10, borderWidth: 1, borderColor: c.ligne, borderBottomWidth: 0 },
  poignee: { width: 40, height: 5, borderRadius: 3, backgroundColor: c.ligne, alignSelf: 'center', marginBottom: 16 },
  ligne: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 20, paddingVertical: 11, marginHorizontal: 8, borderRadius: r.moyen },
  ligneIcone: { width: 40, height: 40, borderRadius: 12, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' },
  ligneTexte: { color: c.texte, fontFamily: f.moyen, fontSize: 16.5 },
  segment: { flexDirection: 'row', backgroundColor: c.fond, borderRadius: 16, padding: 4, borderWidth: 1, borderColor: c.ligne },
  segmentCase: { flex: 1, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  segmentActif: { backgroundColor: c.surface2, borderWidth: 1, borderColor: c.ligne },
  segmentTexte: { color: c.doux, fontFamily: f.demi, fontSize: 14.5 },
  curseur: { gap: 6 },
  curseurTete: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  curseurLibelle: { color: c.doux, fontFamily: f.moyen, fontSize: 14, flex: 1 },
  curseurValeur: { color: c.texte, fontFamily: f.demi, fontSize: 14, fontVariant: ['tabular-nums'] },
  piste: { height: 32, justifyContent: 'center' },
  rail: { height: 4, borderRadius: 2, backgroundColor: c.ligne },
  railActif: { position: 'absolute', height: 4, borderRadius: 2, backgroundColor: c.accent },
  repere: { position: 'absolute', width: 2, height: 12, borderRadius: 1, backgroundColor: c.pale },
  pouce: { position: 'absolute', width: 24, height: 24, borderRadius: 12, backgroundColor: c.texte, borderWidth: 4, borderColor: c.accent },
  boite: { backgroundColor: c.surface, borderRadius: r.grand, padding: 22, gap: 18, borderWidth: 1, borderColor: c.ligne },
  champCadre: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.fond, borderRadius: 16, paddingLeft: 14, borderWidth: 1.5, borderColor: c.accent },
  champ: { flex: 1, color: c.texte, fontFamily: f.moyen, fontSize: 17, paddingVertical: 14 },
  boiteActions: { flexDirection: 'row', gap: 12 },
  attente: { backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  attenteBoite: { backgroundColor: c.surface, padding: 28, borderRadius: r.grand, alignItems: 'center', minWidth: 200 },
});
