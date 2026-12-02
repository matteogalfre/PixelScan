import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, View } from 'react-native';
import { tr } from '../lib/i18n';
import { c, f } from '../theme';
import { T } from './ui';

/**
 * Pavé numérique d'un code PixelScan.
 * Avec `longueur`, le code est vérifié dès le dernier chiffre (déverrouillage) ;
 * sans, on saisit de `min` à `max` chiffres et on valide avec la coche (choix d'un code).
 */
export function PaveCode({ titre, sousTitre, longueur, min = 4, max = 6, desactive = false, onValider, onBiometrie }: {
  titre: string;
  sousTitre?: string;
  longueur?: number;
  min?: number;
  max?: number;
  /** Trop d'essais : les chiffres ne répondent plus le temps de l'attente. */
  desactive?: boolean;
  /** Renvoie false si le code est refusé : le pavé tremble et se vide. */
  onValider: (code: string) => Promise<boolean> | boolean;
  onBiometrie?: () => void;
}) {
  const [code, setCode] = useState('');
  const [occupe, setOccupe] = useState(false);
  const secousse = useRef(new Animated.Value(0)).current;
  const taille = longueur ?? max;

  // un nouveau titre (étape suivante) repart d'un pavé vide
  useEffect(() => setCode(''), [titre]);

  const valider = async (v: string) => {
    setOccupe(true);
    try {
      const ok = await onValider(v);
      if (!ok) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        AccessibilityInfo.announceForAccessibility(longueur ? tr('Code incorrect', 'Wrong code') : tr('Code refusé', 'Code rejected'));
        Animated.sequence([10, -10, 7, -7, 0].map((x) => Animated.timing(secousse, { toValue: x, duration: 55, useNativeDriver: true }))).start();
        setCode('');
      }
    } finally {
      setOccupe(false);
    }
  };

  const taper = (chiffre: string) => {
    if (occupe || desactive || code.length >= taille) return;
    Haptics.selectionAsync().catch(() => {});
    const v = code + chiffre;
    setCode(v);
    if (longueur && v.length === longueur) valider(v);
  };

  const touches = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'gauche', '0', 'effacer'];
  const pret = !longueur && code.length >= min;

  return (
    <View style={s.bloc}>
      <T v="titre" style={{ fontSize: 24, textAlign: 'center' }}>{titre}</T>
      {sousTitre ? <T v="petit" style={{ textAlign: 'center', fontSize: 15 }}>{sousTitre}</T> : null}
      <Animated.View
        style={[s.points, { transform: [{ translateX: secousse }] }]}
        accessible
        accessibilityLiveRegion="polite"
        accessibilityLabel={longueur ? tr(`${code.length} chiffres sur ${longueur}`, `${code.length} of ${longueur} digits`) : tr(`${code.length} chiffres saisis`, `${code.length} digits entered`)}
      >
        {Array.from({ length: longueur ?? Math.max(min, code.length) }, (_, i) => (
          <View key={i} style={[s.point, i < code.length && s.pointPlein]} />
        ))}
      </Animated.View>
      <View style={[s.pave, desactive && { opacity: 0.35 }]}>
        {touches.map((t) => {
          if (t === 'gauche') {
            return onBiometrie ? (
              <Pressable key={t} onPress={onBiometrie} style={s.touche} accessibilityRole="button" accessibilityLabel={tr('Déverrouiller par empreinte', 'Unlock with fingerprint')}>
                <Ionicons name="finger-print" size={28} color={c.accent} />
              </Pressable>
            ) : pret ? (
              <Pressable key={t} onPress={() => valider(code)} style={[s.touche, s.valider]} accessibilityRole="button" accessibilityLabel={tr('Valider le code', 'Confirm code')}>
                <Ionicons name="checkmark" size={30} color={c.fond} />
              </Pressable>
            ) : <View key={t} style={s.touche} />;
          }
          if (t === 'effacer') {
            return (
              <Pressable key={t} onPress={() => setCode((x) => x.slice(0, -1))} style={s.touche} accessibilityRole="button" accessibilityLabel={tr('Effacer un chiffre', 'Delete one digit')}>
                <Ionicons name="backspace-outline" size={26} color={c.texte} />
              </Pressable>
            );
          }
          return (
            <Pressable
              key={t}
              onPress={() => taper(t)}
              disabled={desactive}
              accessibilityRole="button"
              accessibilityLabel={t}
              accessibilityState={{ disabled: desactive }}
              style={({ pressed }) => [s.touche, s.chiffre, pressed && { backgroundColor: c.surface2 }]}
            >
              <T style={s.chiffreTexte}>{t}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  bloc: { alignItems: 'center', gap: 10, alignSelf: 'stretch' },
  points: { flexDirection: 'row', gap: 14, marginVertical: 18, height: 16 },
  point: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: c.doux },
  pointPlein: { backgroundColor: c.texte, borderColor: c.texte },
  pave: { flexDirection: 'row', flexWrap: 'wrap', width: 282, justifyContent: 'space-between', rowGap: 14 },
  touche: { width: 80, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  chiffre: { backgroundColor: c.surface },
  chiffreTexte: { fontFamily: f.demi, fontSize: 28 },
  valider: { backgroundColor: c.menthe },
});
