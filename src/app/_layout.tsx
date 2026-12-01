import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as LocalAuthentication from 'expo-local-authentication';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Scanner } from '../../modules/scanner';
import { Partages } from '../components/Partages';
import { Bouton, T } from '../components/ui';
import { chargerDocs, RACINE } from '../lib/docs';
import { tr } from '../lib/i18n';
import { c } from '../theme';

SplashScreen.preventAutoHideAsync().catch(() => {});
SystemUI.setBackgroundColorAsync(c.fond).catch(() => {});

/** Après combien de temps en arrière-plan on redemande l'empreinte. */
const DELAI_VERROU = 30_000;

export default function Layout() {
  const [polices] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const [verrouille, setVerrouille] = useState(true);
  const [pret, setPret] = useState(false);
  const enCours = useRef(false);
  const parti = useRef<number | null>(null);

  const deverrouiller = useCallback(async () => {
    if (enCours.current) return;
    enCours.current = true;
    try {
      // builds de test pilotés par ADB : pas de verrou (EXPO_PUBLIC_SANS_VERROU=1 au build)
      if (process.env.EXPO_PUBLIC_SANS_VERROU === '1') { setVerrouille(false); return; }
      const dispo = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
      if (!dispo) { setVerrouille(false); return; }
      const r = await LocalAuthentication.authenticateAsync({
        promptMessage: tr('Déverrouiller PixelScan', 'Unlock PixelScan'),
        cancelLabel: tr('Annuler', 'Cancel'),
        disableDeviceFallback: false,
      });
      if (r.success) setVerrouille(false);
    } finally {
      enCours.current = false;
    }
  }, []);

  useEffect(() => {
    chargerDocs().then(() => setPret(true));
    // fichiers temporaires d'un export ou d'un scan précédent
    Scanner.supprimer(`${RACINE}/../cache_export`);
    // photos d'un scan interrompu (app fermée, scan abandonné)
    Scanner.supprimer(`${RACINE}/../brouillon`);
    deverrouiller();
    const sub = AppState.addEventListener('change', (e) => {
      if (e === 'background') parti.current = Date.now();
      if (e === 'active' && parti.current && Date.now() - parti.current > DELAI_VERROU) {
        parti.current = null;
        setVerrouille(true);
        deverrouiller();
      }
    });
    return () => sub.remove();
  }, [deverrouiller]);

  const charge = pret && polices;
  useEffect(() => { if (charge) SplashScreen.hideAsync().catch(() => {}); }, [charge]);
  if (!charge) return null;

  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.fond }, animation: 'fade_from_bottom' }} />
      <Partages actif={!verrouille} />
      {verrouille && (
        <View style={[StyleSheet.absoluteFill, s.verrou]}>
          <View style={s.halo}>
            <Image source={require('../../assets/icon.png')} style={s.logo} />
          </View>
          <T v="titre" style={{ fontSize: 28 }}>PixelScan</T>
          <T v="petit" style={{ fontSize: 15 }}>{tr('Vos documents sont verrouillés.', 'Your documents are locked.')}</T>
          <Bouton texte={tr('Déverrouiller', 'Unlock')} icone="finger-print" onPress={deverrouiller} style={{ alignSelf: 'stretch', marginTop: 28 }} />
          <View style={s.pied}>
            <Ionicons name="shield-checkmark-outline" size={14} color={c.pale} />
            <T v="petit" style={{ color: c.pale }}>{tr('Tout reste sur ce téléphone', 'Everything stays on this phone')}</T>
          </View>
        </View>
      )}
    </>
  );
}

const s = StyleSheet.create({
  verrou: { backgroundColor: c.fond, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 40 },
  halo: { width: 140, height: 140, borderRadius: 70, backgroundColor: 'rgba(98,116,255,0.14)', alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  logo: { width: 92, height: 92, borderRadius: 26 },
  pied: { position: 'absolute', bottom: 48, flexDirection: 'row', alignItems: 'center', gap: 6 },
});
