import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as LocalAuthentication from 'expo-local-authentication';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Modal, StyleSheet, View } from 'react-native';
import { Scanner } from '../../modules/scanner';
import { PaveCode } from '../components/PaveCode';
import { Bandeau } from '../components/Bandeau';
import { Partages } from '../components/Partages';
import { Bouton, T } from '../components/ui';
import { chargerDocs, RACINE } from '../lib/docs';
import { tr } from '../lib/i18n';
import { bloqueJusqua, chargerReglages, reglages, remettreEssais, retourDeSortie, retourPrevu, useReglages, verifierCode } from '../lib/reglages';
import { c } from '../theme';

SplashScreen.preventAutoHideAsync().catch(() => {});
SystemUI.setBackgroundColorAsync(c.fond).catch(() => {});

export default function Layout() {
  const [polices] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const [verrouille, setVerrouille] = useState(true);
  const [pret, setPret] = useState(false);
  const [bio, setBio] = useState(false);
  const reg = useReglages();
  const enCours = useRef(false);
  const parti = useRef<number | null>(null);

  const deverrouiller = useCallback(async () => {
    if (enCours.current) return;
    enCours.current = true;
    try {
      // builds de test pilotés par ADB (EXPO_PUBLIC_SANS_VERROU=1 au build) : pas d'empreinte,
      // mais un code PixelScan reste demandé, pour pouvoir tester le pavé
      const test = process.env.EXPO_PUBLIC_SANS_VERROU === '1';
      const reg = await chargerReglages();
      if (reg.verrou === 'aucun' || (test && reg.verrou !== 'code')) { setVerrouille(false); return; }
      // NONE : aucun verrou sur le téléphone ; SECRET : code, schéma ou mot de passe ; BIOMETRIC_* : empreinte ou visage
      const niveau = await LocalAuthentication.getEnrolledLevelAsync().catch(() => LocalAuthentication.SecurityLevel.NONE);
      const empreinte = niveau >= LocalAuthentication.SecurityLevel.BIOMETRIC_WEAK;
      setBio(empreinte);
      if (reg.verrou === 'code') {
        // pas encore de code enregistré : rien à demander
        if (!reg.code) { setVerrouille(false); return; }
        // l'empreinte en raccourci ; sinon (ou en cas d'annulation) le pavé reste affiché
        if (reg.biometrieAvecCode && empreinte && !test) {
          const r = await LocalAuthentication.authenticateAsync({
            promptMessage: tr('Déverrouiller PixelScan', 'Unlock PixelScan'),
            cancelLabel: tr('Utiliser le code', 'Use code'),
            disableDeviceFallback: true,
          });
          if (r.success) { await remettreEssais(); setVerrouille(false); }
        }
        return;
      }
      // téléphone sans aucun verrou : rien à vérifier (Réglages le signale)
      if (niveau === LocalAuthentication.SecurityLevel.NONE) { setVerrouille(false); return; }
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
    // l'app doit s'afficher même si un fichier est abîmé : chaque chargement a son propre repli
    Promise.all([chargerDocs().catch(() => {}), chargerReglages().catch(() => {})]).finally(() => setPret(true));
    // fichiers temporaires d'un export ou d'un scan précédent
    Scanner.supprimer(`${RACINE}/../cache_export`);
    // photos d'un scan interrompu (app fermée, scan abandonné)
    Scanner.supprimer(`${RACINE}/../brouillon`);
    deverrouiller();
    const sub = AppState.addEventListener('change', (e) => {
      // le code du téléphone s'ouvre dans une autre fenêtre : ce n'est pas un départ
      if (enCours.current) return;
      if (e === 'background') {
        parti.current = Date.now();
        // verrouillage immédiat : l'écran se couvre avant la capture des apps récentes
        if (reglages().verrou !== 'aucun' && reglages().delaiVerrou === 0 && !retourPrevu()) setVerrouille(true);
      }
      if (e === 'active' && parti.current) {
        const absence = Date.now() - parti.current;
        parti.current = null;
        // retour d'un sélecteur de fichiers ou d'un partage ouvert par l'app : pas de nouveau verrou
        if (retourDeSortie()) return;
        if (reglages().verrou !== 'aucun' && absence >= reglages().delaiVerrou) {
          setVerrouille(true);
          deverrouiller();
        }
      }
    });
    return () => sub.remove();
  }, [deverrouiller]);

  // pavé bloqué après trop d'erreurs : compte à rebours
  const [maintenant, setMaintenant] = useState(Date.now());
  const bloque = verrouille ? bloqueJusqua() : 0;
  useEffect(() => {
    if (!bloque) return;
    const t = setInterval(() => setMaintenant(Date.now()), 1000);
    return () => clearInterval(t);
  }, [bloque]);
  const reste = bloque ? Math.max(1, Math.ceil((bloque - maintenant) / 1000)) : 0;

  const charge = pret && polices;
  useEffect(() => { if (charge) SplashScreen.hideAsync().catch(() => {}); }, [charge]);
  if (!charge) return null;

  const pave = reg.verrou === 'code' && reg.code;
  const attente = reste >= 60 ? tr(`Trop d'essais. Réessayez dans ${Math.ceil(reste / 60)} min`, `Too many tries. Try again in ${Math.ceil(reste / 60)} min`)
    : tr(`Trop d'essais. Réessayez dans ${reste} s`, `Too many tries. Try again in ${reste} s`);

  return (
    <>
      <StatusBar style="light" />
      {/* verrouillée, l'app ne laisse rien lire aux lecteurs d'écran sous le verrou */}
      <View style={{ flex: 1 }} importantForAccessibility={verrouille ? 'no-hide-descendants' : 'auto'}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.fond }, animation: 'fade_from_bottom' }} />
        <Partages actif={!verrouille} />
        <Bandeau />
      </View>
      {/* une fenêtre à part, ouverte en dernier : elle passe aussi au-dessus des feuilles et fenêtres déjà ouvertes */}
      <Modal visible={verrouille} animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => BackHandler.exitApp()}>
        {pave ? (
          <View style={[s.plein, s.verrou]}>
            <PaveCode
              titre="PixelScan"
              sousTitre={reste ? attente : tr('Entrez votre code', 'Enter your code')}
              longueur={reg.code!.longueur}
              desactive={reste > 0}
              onValider={async (v) => { const ok = await verifierCode(v); if (ok) setVerrouille(false); else setMaintenant(Date.now()); return ok; }}
              onBiometrie={reg.biometrieAvecCode && bio ? deverrouiller : undefined}
            />
            <View style={s.pied}>
              <Ionicons name="shield-checkmark-outline" size={14} color={c.pale} />
              <T v="petit" style={{ color: c.pale }}>{tr('Tout reste sur ce téléphone', 'Everything stays on this phone')}</T>
            </View>
          </View>
        ) : (
          <View style={[s.plein, s.verrou]}>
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
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  plein: { flex: 1 },
  verrou: { backgroundColor: c.fond, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 40 },
  halo: { width: 140, height: 140, borderRadius: 70, backgroundColor: 'rgba(98,116,255,0.14)', alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  logo: { width: 92, height: 92, borderRadius: 26 },
  pied: { position: 'absolute', bottom: 48, flexDirection: 'row', alignItems: 'center', gap: 6 },
});
