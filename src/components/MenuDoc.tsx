import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import {
  creerDossier, dateCourte, fichier, fusionner, nbPages, nomPris, rangerDoc, renommer, supprimerDoc, useDocs, useDossiers, type Doc,
} from '../lib/docs';
import { c, r } from '../theme';
import { Export } from './Export';
import { EditeurDossier } from './EditeurDossier';
import { Attente, DemandeNom, Feuille, LigneMenu, T } from './ui';
import { tr } from '../lib/i18n';

/** Menu « ⋯ » d'un document : renommer, ranger, partager, enregistrer, fusionner, supprimer. */
export function MenuDoc({ doc, onFermer, apresSuppression, apresFusion }: {
  doc: Doc | undefined; onFermer: () => void; apresSuppression?: () => void; apresFusion?: (versId: string) => void;
}) {
  const docs = useDocs();
  const dossiers = useDossiers();
  const [nommer, setNommer] = useState(false);
  const [exporter, setExporter] = useState<'partager' | 'enregistrer' | null>(null);
  const [ranger, setRanger] = useState(false);
  const [nouveauDossier, setNouveauDossier] = useState(false);
  const [fusion, setFusion] = useState(false);
  const [travail, setTravail] = useState(false);
  const [cible, setCible] = useState<Doc | undefined>(undefined);
  const d = doc ?? cible;

  const ouvrir = (f: () => void) => { setCible(doc); onFermer(); setTimeout(f, 250); };

  const supprimer = () => {
    if (!doc) return;
    onFermer();
    Alert.alert(tr('Supprimer ce document ?', 'Delete this document?'), tr(`« ${doc.nom} » et ses ${nbPages(doc.pages.length)} seront effacés de l'app.`, `“${doc.nom}” and its ${nbPages(doc.pages.length)} will be erased from the app.`), [
      { text: tr('Annuler', 'Cancel'), style: 'cancel' },
      { text: tr('Supprimer', 'Delete'), style: 'destructive', onPress: async () => { await supprimerDoc(doc.id); apresSuppression?.(); } },
    ]);
  };

  const fusionnerAvec = (vers: Doc) => {
    if (!cible) return;
    setFusion(false);
    Alert.alert(
      tr('Fusionner ?', 'Merge?'),
      tr(`Les ${nbPages(cible.pages.length)} de « ${cible.nom} » vont à la fin de « ${vers.nom} ». « ${cible.nom} » disparaîtra ensuite.`, `The ${nbPages(cible.pages.length)} of “${cible.nom}” go to the end of “${vers.nom}”. “${cible.nom}” is then removed.`),
      [
        { text: tr('Annuler', 'Cancel'), style: 'cancel' },
        {
          text: tr('Fusionner', 'Merge'),
          onPress: async () => {
            setTravail(true);
            try { await fusionner(cible.id, vers.id); } finally { setTravail(false); }
            apresFusion?.(vers.id);
          },
        },
      ],
    );
  };

  const autres = docs.filter((x) => x.id !== cible?.id).sort((a, b) => b.cree - a.cree);

  return (
    <>
      <Feuille visible={!!doc} onFermer={onFermer}>
        {d && (
          <View style={s.tete}>
            <Image source={fichier(d.pages[0]?.miniature ?? '')} style={s.mini} contentFit="cover" />
            <View style={{ flex: 1, gap: 4 }}>
              <T v="sous" numberOfLines={2}>{d.nom}</T>
              <T v="petit">{dateCourte(d.cree)} · {nbPages(d.pages.length)}{d.dossier ? ` · ${d.dossier}` : ''}</T>
            </View>
          </View>
        )}
        <LigneMenu icone="pencil-outline" texte={tr('Renommer', 'Rename')} onPress={() => ouvrir(() => setNommer(true))} />
        <LigneMenu icone="folder-outline" texte={tr('Ranger dans un dossier', 'Move to folder')} detail={d?.dossier ?? tr('Aucun dossier', 'No folder')} onPress={() => ouvrir(() => setRanger(true))} />
        <LigneMenu icone="share-social-outline" texte={tr('Partager', 'Share')} onPress={() => ouvrir(() => setExporter('partager'))} />
        <LigneMenu icone="download-outline" texte={tr('Enregistrer', 'Save')} detail={tr('Dans Téléchargements/PixelScan', 'In Downloads/PixelScan')} onPress={() => ouvrir(() => setExporter('enregistrer'))} />
        {docs.length > 1 && <LigneMenu icone="git-merge-outline" texte={tr('Fusionner avec…', 'Merge with…')} detail={tr('Ajouter ses pages à un autre document', 'Add its pages to another document')} onPress={() => ouvrir(() => setFusion(true))} />}
        <LigneMenu icone="trash-outline" texte={tr('Supprimer', 'Delete')} onPress={supprimer} danger />
      </Feuille>

      <Feuille visible={ranger} onFermer={() => setRanger(false)} titre={tr('Ranger dans…', 'Move to…')}>
        <ScrollView style={{ maxHeight: 380 }}>
          {dossiers.map((d) => (
            <LigneMenu
              key={d.nom}
              icone={d.icone as any}
              couleur={d.couleur}
              texte={d.nom}
              detail={cible?.dossier === d.nom ? tr('Dossier actuel', 'Current folder') : undefined}
              onPress={async () => { setRanger(false); if (cible) await rangerDoc(cible.id, d.nom); }}
            />
          ))}
        </ScrollView>
        <LigneMenu icone="add-circle-outline" texte={tr('Nouveau dossier…', 'New folder…')} onPress={() => { setRanger(false); setTimeout(() => setNouveauDossier(true), 250); }} />
        {cible?.dossier && (
          <LigneMenu icone="remove-circle-outline" texte={tr('Sortir du dossier', 'Remove from folder')} onPress={async () => { setRanger(false); await rangerDoc(cible.id, undefined); }} />
        )}
      </Feuille>

      <Feuille visible={fusion} onFermer={() => setFusion(false)} titre={tr('Fusionner avec…', 'Merge with…')}>
        <ScrollView style={{ maxHeight: 460 }}>
          {autres.map((x) => (
            <LigneMenu key={x.id} icone="document-outline" texte={x.nom} detail={`${dateCourte(x.cree)} · ${nbPages(x.pages.length)}`} onPress={() => fusionnerAvec(x)} />
          ))}
        </ScrollView>
      </Feuille>

      <DemandeNom
        visible={nommer}
        titre={tr('Renommer', 'Rename')}
        initial={cible?.nom ?? ''}
        verifier={(n) => (nomPris(n, cible?.id) ? tr('Un document porte déjà ce nom', 'A document already has this name') : null)}
        onFermer={() => setNommer(false)}
        onValider={async (nom) => { if (cible) await renommer(cible.id, nom); setNommer(false); }}
      />
      <EditeurDossier
        visible={nouveauDossier}
        titre={tr('Nouveau dossier', 'New folder')}
        existants={dossiers}
        onFermer={() => setNouveauDossier(false)}
        onValider={async (d) => {
          setNouveauDossier(false);
          await creerDossier(d);
          if (cible) await rangerDoc(cible.id, d.nom);
        }}
      />
      <Export doc={cible} action={exporter} onFermer={() => setExporter(null)} />
      {travail && <Attente texte={tr('Fusion…', 'Merging…')} />}
    </>
  );
}

export const ouvrirDoc = (id: string) => router.push({ pathname: '/doc/[id]', params: { id } });

const s = StyleSheet.create({
  tete: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 24, paddingBottom: 16, marginBottom: 6, borderBottomWidth: 1, borderBottomColor: c.ligne },
  mini: { width: 54, height: 72, borderRadius: r.petit / 1.5, backgroundColor: c.surface2 },
});
