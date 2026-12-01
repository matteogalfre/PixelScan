import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { DOSSIER_DEFAUT, type Dossier } from '../lib/docs';
import { c, f, r } from '../theme';
import { Bouton, T } from './ui';
import { tr } from '../lib/i18n';

export const ICONES_DOSSIER = [
  'folder', 'medkit', 'briefcase', 'home', 'person', 'people', 'heart', 'game-controller',
  'airplane', 'car', 'cash', 'receipt', 'school', 'paw', 'barbell', 'restaurant',
] as const;
export const COULEURS_DOSSIER = ['#6274FF', '#3DB6F2', '#7CF3D0', '#4CC38A', '#F7D046', '#FFB547', '#FF6B6B', '#FF7EB6', '#C77DFF', '#9AA1B2'];

/** Créer ou modifier un dossier : nom, icône, couleur. Couche posée sur l'écran (clavier fiable). */
export function EditeurDossier({ visible, initial, titre, existants, onValider, onFermer, onSupprimer }: {
  visible: boolean; initial?: Dossier; titre: string; existants: Dossier[];
  onValider: (d: Dossier) => void; onFermer: () => void; onSupprimer?: () => void;
}) {
  const [nom, setNom] = useState('');
  const [icone, setIcone] = useState(DOSSIER_DEFAUT.icone);
  const [couleur, setCouleur] = useState(DOSSIER_DEFAUT.couleur);
  const champ = useRef<TextInput>(null);

  useEffect(() => {
    if (!visible) return;
    setNom(initial?.nom ?? '');
    setIcone(initial?.icone ?? DOSSIER_DEFAUT.icone);
    setCouleur(initial?.couleur ?? DOSSIER_DEFAUT.couleur);
    const t = setTimeout(() => champ.current?.focus(), 60);
    const h = BackHandler.addEventListener('hardwareBackPress', () => { onFermer(); return true; });
    return () => { clearTimeout(t); h.remove(); };
  }, [visible]);

  if (!visible) return null;
  const n = nom.trim();
  const pris = existants.some((d) => d.nom !== initial?.nom && d.nom.toLocaleLowerCase('fr') === n.toLocaleLowerCase('fr'));
  const ok = n.length > 0 && !pris;

  return (
    <Pressable style={[StyleSheet.absoluteFill, s.voile]} onPress={onFermer}>
      <Pressable style={s.boite} onPress={() => {}}>
        <View style={s.tete}>
          <View style={[s.apercu, { backgroundColor: `${couleur}26`, borderColor: couleur }]}>
            <Ionicons name={icone as any} size={22} color={couleur} />
          </View>
          <T v="sous" style={{ flex: 1 }}>{titre}</T>
        </View>
        <View style={[s.champCadre, pris && { borderColor: c.danger }]}>
          <TextInput
            ref={champ}
            value={nom}
            onChangeText={setNom}
            autoFocus
            placeholder={tr('Santé, Travail, Perso…', 'Health, Work, Personal…')}
            placeholderTextColor={c.pale}
            selectionColor={couleur}
            cursorColor={couleur}
            style={s.champ}
            returnKeyType="done"
          />
        </View>
        {pris && <T v="petit" style={{ color: c.danger, marginTop: -6 }}>{tr('Ce dossier existe déjà', 'This folder already exists')}</T>}
        <T v="label">{tr('Icône', 'Icon')}</T>
        <View style={s.grille}>
          {ICONES_DOSSIER.map((i) => (
            <Pressable key={i} onPress={() => setIcone(i)} style={[s.case, icone === i && { backgroundColor: `${couleur}26`, borderColor: couleur }]}>
              <Ionicons name={i as any} size={21} color={icone === i ? couleur : c.doux} />
            </Pressable>
          ))}
        </View>
        <T v="label">{tr('Couleur', 'Color')}</T>
        <View style={s.couleurs}>
          {COULEURS_DOSSIER.map((k) => (
            <Pressable key={k} onPress={() => setCouleur(k)} style={[s.pastille, { backgroundColor: k }, couleur === k && s.pastilleActive]}>
              {couleur === k && <Ionicons name="checkmark" size={15} color={c.fond} />}
            </Pressable>
          ))}
        </View>
        <View style={s.actions}>
          <Bouton texte={tr('Annuler', 'Cancel')} variante="secondaire" compact onPress={onFermer} style={{ flex: 1 }} />
          <Bouton texte={tr('Valider', 'OK')} compact onPress={() => ok && onValider({ nom: n, icone, couleur })} style={{ flex: 1, opacity: ok ? 1 : 0.5 }} />
        </View>
        {onSupprimer && (
          <Pressable onPress={onSupprimer} style={{ alignSelf: 'center', paddingTop: 4 }} hitSlop={8}>
            <T v="petit" style={{ color: c.danger }}>{tr('Supprimer le dossier (ses documents restent)', 'Delete folder (its documents stay)')}</T>
          </Pressable>
        )}
      </Pressable>
    </Pressable>
  );
}

const s = StyleSheet.create({
  voile: { backgroundColor: 'rgba(0,0,0,0.55)', paddingTop: '14%', paddingHorizontal: 18, zIndex: 50, elevation: 50 },
  boite: { backgroundColor: c.surface, borderRadius: r.grand, padding: 20, gap: 14, borderWidth: 1, borderColor: c.ligne },
  tete: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  apercu: { width: 42, height: 42, borderRadius: 13, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  champCadre: { backgroundColor: c.fond, borderRadius: 16, paddingHorizontal: 14, borderWidth: 1.5, borderColor: c.ligne },
  champ: { color: c.texte, fontFamily: f.moyen, fontSize: 17, paddingVertical: 13 },
  grille: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  case: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fond, borderWidth: 1.5, borderColor: c.ligne },
  couleurs: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pastille: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  pastilleActive: { borderWidth: 3, borderColor: c.texte },
  actions: { flexDirection: 'row', gap: 12, marginTop: 4 },
});
