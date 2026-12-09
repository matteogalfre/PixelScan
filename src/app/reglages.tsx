import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import * as DocumentPicker from 'expo-document-picker';
import * as LocalAuthentication from 'expo-local-authentication';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Switch, ToastAndroid, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Scanner } from '../../modules/scanner';
import { annoncer } from '../components/Bandeau';
import { PaveCode } from '../components/PaveCode';
import { Attente, Bouton, DemandeNom, Entete, Feuille, LigneMenu, Rond, T, type Icone } from '../components/ui';
import { useCorbeille, useDocs } from '../lib/docs';
import { codeErreur, signaler } from '../lib/erreurs';
import { taille } from '../lib/outils';
import { creerSauvegarde, demandeMotDePasse, restaurerSauvegarde, type Sauvegarde } from '../lib/sauvegarde';
import { enFrancais, pl, tr } from '../lib/i18n';
import { definirCode, DEPOT, majReglages, sortieVolontaire, useReglages, type Verrou } from '../lib/reglages';
import { c, f, r } from '../theme';

const VERROUS: { id: Verrou; icone: Icone; titre: string; detail: string }[] = [
  { id: 'aucun', icone: 'lock-open-outline', titre: tr('Aucun', 'None'), detail: tr("L'app s'ouvre directement", 'The app opens directly') },
  { id: 'appareil', icone: 'finger-print', titre: tr('Empreinte ou code du téléphone', 'Fingerprint or phone PIN'), detail: tr('Comme pour déverrouiller le téléphone', 'Same as unlocking your phone') },
  { id: 'code', icone: 'keypad-outline', titre: tr('Code PixelScan', 'PixelScan code'), detail: tr('Un code de 4 à 6 chiffres, propre à l’app', 'A 4 to 6 digit code, just for this app') },
];

const DELAIS = [
  { ms: 0, libelle: tr('Immédiatement', 'Immediately') },
  { ms: 30_000, libelle: tr('Après 30 secondes', 'After 30 seconds') },
  { ms: 300_000, libelle: tr('Après 5 minutes', 'After 5 minutes') },
];

export default function Reglages() {
  const ins = useSafeAreaInsets();
  const reg = useReglages();
  const [choixVerrou, setChoixVerrou] = useState(false);
  const [choixDelai, setChoixDelai] = useState(false);
  const [nouveauCode, setNouveauCode] = useState(false);
  const [niveau, setNiveau] = useState<LocalAuthentication.SecurityLevel | null>(null);
  const version = Constants.expoConfig?.version ?? '';
  const docs = useDocs();
  const corbeille = useCorbeille();
  // sauvegarde : choix → (mot de passe) → fichier prêt → enregistrer ou envoyer
  const [choixSauvegarde, setChoixSauvegarde] = useState(false);
  const [mdpSauvegarde, setMdpSauvegarde] = useState(false);
  const [prete, setPrete] = useState<Sauvegarde | null>(null);
  const [mdpRestauration, setMdpRestauration] = useState<string | null>(null);
  const [attente, setAttente] = useState<string | null>(null);

  const sauvegarder = async (mdp: string | null) => {
    setAttente(tr('Préparation de la sauvegarde…', 'Preparing the backup…'));
    try {
      setPrete(await creerSauvegarde(mdp));
    } catch (e) {
      signaler(e, tr('La sauvegarde a échoué', 'The backup failed'));
    } finally {
      setAttente(null);
    }
  };

  const sortirSauvegarde = async (comment: 'enregistrer' | 'envoyer') => {
    if (!prete) return;
    const f = prete;
    setPrete(null);
    try {
      if (comment === 'envoyer') {
        sortieVolontaire();
        Scanner.partager([f.chemin], f.mime, f.nom);
      } else {
        const ou = await Scanner.enregistrer(f.chemin, f.nom, f.mime);
        annoncer(tr(`Sauvegarde dans Téléchargements/${ou}`, `Backup saved to Downloads/${ou}`));
      }
      await majReglages({ derniereSauvegarde: Date.now() });
    } catch (e) {
      signaler(e, tr('Enregistrement impossible', 'Could not save'));
    }
  };

  const restaurer = async (uri: string, mdp: string | null) => {
    setAttente(tr('Restauration…', 'Restoring…'));
    try {
      const r = await restaurerSauvegarde(uri, mdp);
      const morceaux = [tr(`${r.ajoutes} ${pl(r.ajoutes, 'document ajouté', 'documents ajoutés')}`, `${r.ajoutes} ${pl(r.ajoutes, 'document', 'documents')} added`)];
      if (r.deja) morceaux.push(tr(`${r.deja} déjà là`, `${r.deja} already here`));
      if (r.abimes) morceaux.push(tr(`${r.abimes} illisible(s)`, `${r.abimes} unreadable`));
      annoncer(morceaux.join(' · '));
    } catch (e) {
      if (codeErreur(e) === 'ERR_PASSWORD') {
        ToastAndroid.show(tr('Mot de passe incorrect', 'Wrong password'), ToastAndroid.SHORT);
        setMdpRestauration(uri);
      } else signaler(e, tr('Cette sauvegarde ne peut pas être lue', 'This backup cannot be read'));
    } finally {
      setAttente(null);
    }
  };

  const choisirSauvegarde = async () => {
    sortieVolontaire();
    const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: false });
    const uri = r.canceled ? null : r.assets?.[0]?.uri;
    if (!uri) return;
    try {
      if (await demandeMotDePasse(uri)) setMdpRestauration(uri);
      else await restaurer(uri, null);
    } catch (e) {
      signaler(e, tr("Ce fichier n'est pas une sauvegarde PixelScan", 'This file is not a PixelScan backup'));
    }
  };

  const jours = reg.derniereSauvegarde ? Math.floor((Date.now() - reg.derniereSauvegarde) / 86_400_000) : null;
  const vieille = docs.length > 0 && (jours === null || jours > 30);
  const detailSauvegarde = jours === null
    ? tr('Jamais sauvegardé', 'Never backed up')
    : jours === 0 ? tr("Dernière : aujourd'hui", 'Last: today')
    : tr(`Dernière : il y a ${jours} ${pl(jours, 'jour', 'jours')}`, `Last: ${jours} ${pl(jours, 'day', 'days')} ago`);

  useEffect(() => {
    LocalAuthentication.getEnrolledLevelAsync().then(setNiveau, () => setNiveau(LocalAuthentication.SecurityLevel.NONE));
  }, []);
  const bio = niveau !== null && niveau >= LocalAuthentication.SecurityLevel.BIOMETRIC_WEAK;
  const telephoneSansVerrou = niveau === LocalAuthentication.SecurityLevel.NONE;

  const ouvrir = (url: string) => {
    sortieVolontaire();
    Linking.openURL(url).catch(() => ToastAndroid.show(tr('Aucun navigateur trouvé', 'No browser found'), ToastAndroid.SHORT));
  };
  const verrou = VERROUS.find((v) => v.id === reg.verrou)!;

  return (
    <View style={s.plein}>
      <Entete titre={tr('Réglages', 'Settings')} onRetour={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: ins.bottom + 30, gap: 8 }}>
        <T v="label" style={s.section}>{tr('Sécurité', 'Security')}</T>
        <View style={s.carte}>
          <LigneMenu icone={verrou.icone} texte={tr('Verrouillage', 'App lock')} detail={verrou.titre} onPress={() => setChoixVerrou(true)} />
          {reg.verrou === 'appareil' && telephoneSansVerrou && (
            <View style={s.alerte}>
              <Ionicons name="warning-outline" size={18} color="#FFB547" />
              <T v="petit" style={{ flex: 1, color: '#FFB547' }}>
                {tr(
                  "Ce téléphone n'a ni code ni empreinte : l'app s'ouvre sans rien demander. Ajoutez un verrou d'écran au téléphone, ou choisissez un code PixelScan.",
                  'This phone has no PIN or fingerprint set up, so the app opens without asking. Set a screen lock on the phone, or choose a PixelScan code.',
                )}
              </T>
            </View>
          )}
          {reg.verrou === 'code' && (
            <LigneMenu icone="keypad-outline" texte={tr('Changer le code', 'Change code')} onPress={() => setNouveauCode(true)} />
          )}
          {reg.verrou === 'code' && bio && (
            <Interrupteur
              icone="finger-print"
              texte={tr('Déverrouiller aussi par empreinte', 'Also unlock with fingerprint')}
              valeur={reg.biometrieAvecCode}
              onChange={(v) => majReglages({ biometrieAvecCode: v })}
            />
          )}
          {reg.verrou !== 'aucun' && (
            <LigneMenu
              icone="time-outline"
              texte={tr('Verrouiller après', 'Lock after')}
              detail={(DELAIS.find((d) => d.ms === reg.delaiVerrou) ?? DELAIS[1]).libelle}
              onPress={() => setChoixDelai(true)}
            />
          )}
        </View>

        <T v="label" style={s.section}>{tr('Mes documents', 'My documents')}</T>
        <View style={s.carte}>
          <LigneMenu icone="cloud-upload-outline" texte={tr('Sauvegarder', 'Back up')} detail={detailSauvegarde} couleur={vieille ? '#FFB547' : undefined} onPress={() => setChoixSauvegarde(true)} />
          <LigneMenu icone="cloud-download-outline" texte={tr('Restaurer une sauvegarde', 'Restore a backup')} detail={tr('Ajoute ses documents à ceux de l’app', 'Adds its documents to the app')} onPress={choisirSauvegarde} />
          <LigneMenu
            icone="trash-outline"
            texte={tr('Corbeille', 'Bin')}
            detail={corbeille.length ? tr(`${corbeille.length} ${pl(corbeille.length, 'document', 'documents')}, gardés 30 jours`, `${corbeille.length} ${pl(corbeille.length, 'document', 'documents')}, kept 30 days`) : tr('Vide', 'Empty')}
            onPress={() => router.push('/corbeille')}
          />
        </View>

        <T v="label" style={s.section}>{tr('Scan', 'Scanning')}</T>
        <View style={s.carte}>
          <Interrupteur
            icone="flash-outline"
            texte={tr('Prise automatique', 'Auto capture')}
            detail={tr('Photo dès que la feuille ne bouge plus. Sinon, appuyez sur le déclencheur.', 'Takes the photo once the page stops moving. Otherwise, tap the shutter.')}
            valeur={reg.captureAuto}
            onChange={(v) => majReglages({ captureAuto: v })}
          />
        </View>

        <T v="label" style={s.section}>{tr('Langue', 'Language')}</T>
        <View style={s.carte}>
          <LigneMenu
            icone="language-outline"
            texte={tr("Langue de l'app", 'App language')}
            detail={`${enFrancais ? 'Français' : 'English'} · ${tr("prise en compte au prochain lancement de l'app", 'applied the next time the app starts')}`}
            onPress={() => { sortieVolontaire(); Scanner.ouvrirLangue(); }}
          />
        </View>

        <T v="label" style={s.section}>{tr('À propos', 'About')}</T>
        <View style={s.carte}>
          <LigneMenu icone="logo-github" texte={tr('Code source sur GitHub', 'Source code on GitHub')} detail="matteogalfre/PixelScan" onPress={() => ouvrir(DEPOT)} />
          <LigneMenu icone="star-outline" couleur="#F7D046" texte={tr('Mettre une étoile', 'Star the project')} detail={tr('Ça aide d’autres personnes à trouver l’app', 'It helps other people find the app')} onPress={() => ouvrir(DEPOT)} />
          <LigneMenu icone="bug-outline" texte={tr('Signaler un problème ou proposer une idée', 'Report a bug or suggest an idea')} onPress={() => ouvrir(`${DEPOT}/issues/new/choose`)} />
          <LigneMenu icone="document-text-outline" texte={tr('Licence', 'License')} detail={tr('GPL-3.0, logiciel libre', 'GPL-3.0, free software')} onPress={() => ouvrir(`${DEPOT}/blob/main/LICENSE`)} />
        </View>

        <View style={s.pied}>
          <Ionicons name="shield-checkmark-outline" size={16} color={c.menthe} />
          <T v="petit" style={{ textAlign: 'center' }}>
            {tr(
              `PixelScan ${version}\nAucune permission Internet : vos documents ne quittent jamais ce téléphone.`,
              `PixelScan ${version}\nNo internet permission: your documents never leave this phone.`,
            )}
          </T>
        </View>
      </ScrollView>

      <Feuille visible={choixVerrou} onFermer={() => setChoixVerrou(false)} titre={tr('Verrouillage', 'App lock')}>
        {VERROUS.map((v) => (
          <LigneMenu
            key={v.id}
            icone={reg.verrou === v.id ? 'checkmark-circle' : v.icone}
            couleur={reg.verrou === v.id ? c.menthe : undefined}
            texte={v.titre}
            detail={v.detail}
            onPress={() => {
              setChoixVerrou(false);
              if (v.id === reg.verrou) return;
              // passer au code PixelScan : toujours un code neuf, jamais un ancien code oublié
              if (v.id === 'code') setTimeout(() => setNouveauCode(true), 250);
              else majReglages({ verrou: v.id, code: undefined, essais: undefined });
            }}
          />
        ))}
      </Feuille>

      <Feuille visible={choixDelai} onFermer={() => setChoixDelai(false)} titre={tr("Verrouiller l'app", 'Lock the app')}>
        {DELAIS.map((d) => (
          <LigneMenu
            key={d.ms}
            icone={reg.delaiVerrou === d.ms ? 'checkmark-circle' : 'ellipse-outline'}
            couleur={reg.delaiVerrou === d.ms ? c.menthe : undefined}
            texte={d.libelle}
            onPress={() => { setChoixDelai(false); majReglages({ delaiVerrou: d.ms }); }}
          />
        ))}
      </Feuille>

      <NouveauCode visible={nouveauCode} onFermer={() => setNouveauCode(false)} />

      <Feuille visible={choixSauvegarde} onFermer={() => setChoixSauvegarde(false)} titre={tr('Sauvegarder mes documents', 'Back up my documents')}>
        <View style={s.corpsFeuille}>
          <T v="petit">{tr(
            "Un seul fichier avec tous vos documents, vos dossiers et votre signature. Gardez-le sur un ordinateur ou dans votre cloud : PixelScan n'a pas Internet et ne sauvegarde rien tout seul. Pour tout retrouver sur un autre téléphone : Réglages › Restaurer.",
            'One file with all your documents, folders and signature. Keep it on a computer or in your cloud: PixelScan has no internet access and backs up nothing on its own. To get everything back on another phone: Settings › Restore.',
          )}</T>
          <Bouton texte={tr('Avec un mot de passe', 'With a password')} icone="lock-closed-outline" onPress={() => { setChoixSauvegarde(false); setTimeout(() => setMdpSauvegarde(true), 250); }} />
          <Bouton texte={tr('Sans mot de passe (ZIP)', 'Without a password (ZIP)')} icone="archive-outline" variante="secondaire" onPress={() => { setChoixSauvegarde(false); sauvegarder(null); }} />
        </View>
      </Feuille>

      <Feuille visible={!!prete} onFermer={() => setPrete(null)} titre={tr('Sauvegarde prête', 'Backup ready')}>
        <View style={s.corpsFeuille}>
          <T v="petit">{prete ? `${prete.nom} · ${taille(prete.taille)}` : ''}</T>
          <Bouton texte={tr('Envoyer (Drive, mail, ordinateur…)', 'Send (Drive, email, computer…)')} icone="share-social-outline" onPress={() => sortirSauvegarde('envoyer')} />
          <Bouton texte={tr('Enregistrer dans Téléchargements', 'Save to Downloads')} icone="download-outline" variante="secondaire" onPress={() => sortirSauvegarde('enregistrer')} />
        </View>
      </Feuille>

      <DemandeNom
        visible={mdpSauvegarde}
        titre={tr('Mot de passe de la sauvegarde', 'Backup password')}
        initial=""
        indication={tr('Au moins 6 caractères', 'At least 6 characters')}
        icone="key-outline"
        libelle={tr('Sauvegarder', 'Back up')}
        verifier={(v) => (v.length < 6 ? tr('Au moins 6 caractères', 'At least 6 characters') : null)}
        enPlus={<T v="petit">{tr('Notez-le bien : sans lui, la sauvegarde ne pourra pas être ouverte. PixelScan ne le garde pas.', 'Write it down: without it the backup cannot be opened. PixelScan does not keep it.')}</T>}
        onFermer={() => setMdpSauvegarde(false)}
        onValider={(v) => { setMdpSauvegarde(false); sauvegarder(v); }}
      />
      <DemandeNom
        visible={!!mdpRestauration}
        titre={tr('Sauvegarde protégée', 'Protected backup')}
        initial=""
        indication={tr('Mot de passe de la sauvegarde', 'Backup password')}
        icone="key-outline"
        libelle={tr('Restaurer', 'Restore')}
        onFermer={() => setMdpRestauration(null)}
        onValider={(v) => { const uri = mdpRestauration!; setMdpRestauration(null); restaurer(uri, v); }}
      />
      {attente && <Attente texte={attente} />}
    </View>
  );
}

/** Choix d'un code PixelScan : on le tape, puis on le confirme. */
function NouveauCode({ visible, onFermer }: { visible: boolean; onFermer: () => void }) {
  const ins = useSafeAreaInsets();
  const [premier, setPremier] = useState<string | null>(null);
  useEffect(() => { if (visible) setPremier(null); }, [visible]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onFermer} statusBarTranslucent>
      <View style={[s.plein, s.modal, { paddingTop: ins.top + 10, paddingBottom: ins.bottom + 20 }]}>
        <Rond nom="close" variante="plein" onPress={onFermer} style={{ alignSelf: 'flex-start' }} />
        <View style={{ flex: 1, justifyContent: 'center' }}>
          {premier === null ? (
            <PaveCode
              titre={tr('Choisissez un code', 'Choose a code')}
              sousTitre={tr('De 4 à 6 chiffres', '4 to 6 digits')}
              onValider={(v) => { setPremier(v); return true; }}
            />
          ) : (
            <PaveCode
              titre={tr('Confirmez le code', 'Confirm the code')}
              sousTitre={tr('Tapez-le une seconde fois', 'Type it once more')}
              longueur={premier.length}
              onValider={async (v) => {
                if (v !== premier) {
                  ToastAndroid.show(tr('Les codes diffèrent, recommencez', "Codes don't match, try again"), ToastAndroid.SHORT);
                  setPremier(null);
                  return false;
                }
                await definirCode(v);
                ToastAndroid.show(tr('Code enregistré', 'Code saved'), ToastAndroid.SHORT);
                onFermer();
                return true;
              }}
            />
          )}
        </View>
        <T v="petit" style={{ textAlign: 'center' }}>
          {tr("Gardez-le en tête : sans lui, il faudra désinstaller l'app et ses documents seront perdus.", 'Keep it in mind: without it, you would have to uninstall the app and lose its documents.')}
        </T>
      </View>
    </Modal>
  );
}

function Interrupteur({ icone, texte, detail, valeur, onChange }: { icone: Icone; texte: string; detail?: string; valeur: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable
      onPress={() => onChange(!valeur)}
      accessibilityRole="switch"
      accessibilityLabel={detail ? `${texte}. ${detail}` : texte}
      accessibilityState={{ checked: valeur }}
      style={({ pressed }) => [s.ligne, pressed && { backgroundColor: c.surface2 }]}
    >
      <View style={s.ligneIcone}><Ionicons name={icone} size={20} color={c.texte} /></View>
      <View style={{ flex: 1 }}>
        <T style={{ fontFamily: f.moyen, fontSize: 15.5 }}>{texte}</T>
        {detail ? <T v="petit">{detail}</T> : null}
      </View>
      <Switch importantForAccessibility="no-hide-descendants" accessible={false} value={valeur} onValueChange={onChange} thumbColor={valeur ? c.menthe : c.doux} trackColor={{ true: 'rgba(124,243,208,0.35)', false: c.surface2 }} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  plein: { flex: 1, backgroundColor: c.fond },
  modal: { paddingHorizontal: 20 },
  section: { marginTop: 14, marginLeft: 4 },
  carte: { backgroundColor: c.surface, borderRadius: r.moyen, borderWidth: 1, borderColor: c.ligne, paddingVertical: 4, overflow: 'hidden' },
  ligne: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingVertical: 12 },
  ligneIcone: { width: 40, height: 40, borderRadius: 12, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' },
  alerte: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginHorizontal: 14, marginBottom: 10, padding: 12, borderRadius: 12, backgroundColor: 'rgba(255,181,71,0.1)' },
  corpsFeuille: { paddingHorizontal: 20, gap: 12 },
  pied: { alignItems: 'center', gap: 8, marginTop: 24, paddingHorizontal: 20 },
});
