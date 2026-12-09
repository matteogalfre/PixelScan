import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, ToastAndroid, View } from 'react-native';
import type { Doc } from '../lib/docs';
import { enregistrer, partager, POIDS_MAX, QUALITES, texteFiligrane, type Format, type Qualite } from '../lib/export';
import { taille } from '../lib/outils';
import { majReglages, useReglages } from '../lib/reglages';
import { Bouton, DemandeNom, Feuille, Segment, T } from './ui';
import { tr } from '../lib/i18n';
import { signaler } from '../lib/erreurs';
import { c, f, r } from '../theme';

const AIDE: Record<Qualite, string> = {
  petite: tr('Le plus léger, pour un mail ou une messagerie.', 'Smallest, for email or messaging.'),
  moyenne: tr('Léger et lisible.', 'Light and readable.'),
  normale: tr('Le bon compromis : net et raisonnable.', 'The right balance: sharp and reasonable.'),
  max: tr('Pleine définition, pour imprimer ou archiver.', 'Full resolution, for printing or archiving.'),
};

type Poids = 'libre' | `${number}`;

/** Format, qualité ou poids maximal, filigrane, puis Partager ou Enregistrer. Un ou plusieurs documents. */
export function Export({ doc, docs, action, onFermer, pages }: {
  doc?: Doc; docs?: Doc[]; action: 'partager' | 'enregistrer' | null; onFermer: () => void; pages?: string[];
}) {
  const liste = docs ?? (doc ? [doc] : []);
  const reg = useReglages();
  const [format, setFormat] = useState<Format>('pdf');
  const [qualite, setQualite] = useState<Qualite>('normale');
  const [poids, setPoids] = useState<Poids>('libre');
  const [filigrane, setFiligrane] = useState(false);
  const [saisie, setSaisie] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const pourQui = reg.filigrane ?? '';

  const lancer = async () => {
    if (!liste.length || !action) return;
    setOccupe(true);
    try {
      const o = {
        format,
        qualite,
        filigrane: filigrane ? texteFiligrane(pourQui) : undefined,
        poidsMax: format === 'pdf' && poids !== 'libre' ? Number(poids) : undefined,
      };
      let tropLourds;
      if (action === 'partager') {
        tropLourds = await partager(liste, o, pages);
      } else {
        const r = await enregistrer(liste, o, pages);
        ToastAndroid.show(tr(`Enregistré dans ${r.ou}`, `Saved to ${r.ou}`), ToastAndroid.LONG);
        tropLourds = r.tropLourds;
      }
      if (tropLourds.length && o.poidsMax) {
        const t = tropLourds.map((x) => taille(x.taille)).join(', ');
        ToastAndroid.show(
          tr(`Impossible de descendre sous ${taille(o.poidsMax)} en restant lisible : ${t}`, `Could not get below ${taille(o.poidsMax)} and stay readable: ${t}`),
          ToastAndroid.LONG,
        );
      }
      onFermer();
    } catch (e) {
      signaler(e, action === 'partager' ? tr('Le partage a échoué', 'Sharing failed') : tr('Enregistrement impossible', 'Could not save'));
    } finally {
      setOccupe(false);
    }
  };

  const basculerFiligrane = () => {
    if (filigrane) setFiligrane(false);
    else setSaisie(true);
  };

  const titre = action === 'enregistrer' ? tr('Enregistrer', 'Save') : tr('Partager', 'Share');
  const plusieurs = liste.length > 1;

  return (
    <>
      <Feuille visible={!!action && !saisie} onFermer={onFermer} titre={plusieurs ? `${titre} · ${liste.length} documents` : titre}>
        <View style={s.corps}>
          <T v="label">{tr('Format', 'Format')}</T>
          <Segment
            options={[{ id: 'pdf', libelle: 'PDF' }, { id: 'image', libelle: tr('Images JPEG', 'JPEG images') }]}
            valeur={format}
            onChange={setFormat}
          />
          {format === 'pdf' && (
            <>
              <T v="label" style={{ marginTop: 10 }}>{tr('Poids maximal', 'Maximum size')}</T>
              <Segment
                options={[{ id: 'libre' as Poids, libelle: tr('Libre', 'Any') }, ...POIDS_MAX.map((p) => ({ id: `${p}` as Poids, libelle: taille(p) }))]}
                valeur={poids}
                onChange={setPoids}
              />
            </>
          )}
          {format === 'pdf' && poids !== 'libre' ? (
            <T v="petit">{tr(
              `PixelScan choisit la meilleure qualité qui tient sous ${taille(Number(poids))}, pour les sites qui refusent les fichiers trop lourds.`,
              `PixelScan picks the best quality that fits under ${taille(Number(poids))}, for sites that reject large files.`,
            )}</T>
          ) : (
            <>
              <T v="label" style={{ marginTop: 10 }}>{tr('Qualité', 'Quality')}</T>
              <Segment options={QUALITES.map((q) => ({ id: q.id, libelle: q.libelle }))} valeur={qualite} onChange={setQualite} />
              <T v="petit">{AIDE[qualite]}{format === 'pdf' ? tr(' Pages au format A4.', ' A4 pages.') : ''}</T>
            </>
          )}

          <Pressable
            onPress={basculerFiligrane}
            accessibilityRole="switch"
            accessibilityState={{ checked: filigrane }}
            style={({ pressed }) => [s.filigrane, filigrane && s.filigraneActif, pressed && { opacity: 0.8 }]}
          >
            <Ionicons name="shield-checkmark-outline" size={20} color={filigrane ? c.menthe : c.doux} />
            <View style={{ flex: 1 }}>
              <T style={{ fontFamily: f.demi }}>{tr('Filigrane anti-fraude', 'Anti-fraud watermark')}</T>
              <T v="petit" numberOfLines={2}>
                {filigrane
                  ? `« ${texteFiligrane(pourQui)} »`
                  : tr("Pour une pièce d'identité, une fiche de paie, un avis d'impôt…", 'For an ID, a payslip, a tax notice…')}
              </T>
            </View>
            <Switch importantForAccessibility="no-hide-descendants" accessible={false} value={filigrane} onValueChange={basculerFiligrane} thumbColor={filigrane ? c.menthe : c.doux} trackColor={{ true: 'rgba(124,243,208,0.35)', false: c.surface2 }} />
          </Pressable>
          {filigrane && (
            <Pressable onPress={() => setSaisie(true)} hitSlop={6} style={{ alignSelf: 'flex-start', marginTop: -4 }}>
              <T v="petit" style={{ color: c.accent }}>{tr('Changer le destinataire', 'Change recipient')}</T>
            </Pressable>
          )}

          <Bouton
            texte={action === 'enregistrer' ? tr('Enregistrer dans Téléchargements', 'Save to Downloads') : tr('Partager', 'Share')}
            icone={action === 'enregistrer' ? 'download-outline' : 'share-social-outline'}
            onPress={lancer}
            occupe={occupe}
            style={{ marginTop: 12 }}
          />
        </View>
      </Feuille>
      <DemandeNom
        visible={!!action && saisie}
        titre={tr('Filigrane anti-fraude', 'Anti-fraud watermark')}
        initial={pourQui}
        indication={tr('Pour qui, pour quoi ? Ex. : agence X, dossier location', 'For whom, for what? E.g. agency X, rental file')}
        icone="shield-checkmark-outline"
        libelle={tr('Ajouter', 'Add')}
        enPlus={
          <T v="petit">{tr(
            'Écrit en travers de chaque page avec la date du jour, fondu dans l’image : la copie ne peut servir que pour ce destinataire.',
            "Written across every page with today's date, merged into the image: the copy can only be used for this recipient.",
          )}</T>
        }
        onFermer={() => setSaisie(false)}
        onValider={async (v) => {
          setSaisie(false);
          setFiligrane(true);
          await majReglages({ filigrane: v });
        }}
      />
    </>
  );
}

const s = StyleSheet.create({
  corps: { paddingHorizontal: 20, gap: 10 },
  filigrane: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10, padding: 12, borderRadius: r.moyen, backgroundColor: c.fond, borderWidth: 1, borderColor: c.ligne },
  filigraneActif: { borderColor: c.menthe, backgroundColor: 'rgba(124,243,208,0.08)' },
});
