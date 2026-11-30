import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import {
  creerDossier, dateCourte, fichier, fusionner, nbPages, nomPris, rangerDoc, renommer, supprimerDoc, useDocs, useDossiers, type Doc,
} from '../lib/docs';
import { c, r } from '../theme';
import { Export } from './Export';
import { Attente, DemandeNom, Feuille, LigneMenu, T } from './ui';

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
    Alert.alert('Supprimer ce document ?', `« ${doc.nom} » et ses ${nbPages(doc.pages.length)} seront effacés de l'app.`, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: async () => { await supprimerDoc(doc.id); apresSuppression?.(); } },
    ]);
  };

  const fusionnerAvec = (vers: Doc) => {
    if (!cible) return;
    setFusion(false);
    Alert.alert(
      'Fusionner ?',
      `Les ${nbPages(cible.pages.length)} de « ${cible.nom} » vont à la fin de « ${vers.nom} ». « ${cible.nom} » disparaîtra ensuite.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Fusionner',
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
        <LigneMenu icone="pencil-outline" texte="Renommer" onPress={() => ouvrir(() => setNommer(true))} />
        <LigneMenu icone="folder-outline" texte="Ranger dans un dossier" detail={d?.dossier ?? 'Aucun dossier'} onPress={() => ouvrir(() => setRanger(true))} />
        <LigneMenu icone="share-social-outline" texte="Partager" onPress={() => ouvrir(() => setExporter('partager'))} />
        <LigneMenu icone="download-outline" texte="Enregistrer" detail="Dans Téléchargements/PixelScan" onPress={() => ouvrir(() => setExporter('enregistrer'))} />
        {docs.length > 1 && <LigneMenu icone="git-merge-outline" texte="Fusionner avec…" detail="Ajouter ses pages à un autre document" onPress={() => ouvrir(() => setFusion(true))} />}
        <LigneMenu icone="trash-outline" texte="Supprimer" onPress={supprimer} danger />
      </Feuille>

      <Feuille visible={ranger} onFermer={() => setRanger(false)} titre="Ranger dans…">
        <ScrollView style={{ maxHeight: 380 }}>
          {dossiers.map((nom) => (
            <LigneMenu
              key={nom}
              icone={cible?.dossier === nom ? 'folder-open' : 'folder-outline'}
              texte={nom}
              onPress={async () => { setRanger(false); if (cible) await rangerDoc(cible.id, nom); }}
            />
          ))}
        </ScrollView>
        <LigneMenu icone="add-circle-outline" texte="Nouveau dossier…" onPress={() => { setRanger(false); setTimeout(() => setNouveauDossier(true), 250); }} />
        {cible?.dossier && (
          <LigneMenu icone="remove-circle-outline" texte="Sortir du dossier" onPress={async () => { setRanger(false); await rangerDoc(cible.id, undefined); }} />
        )}
      </Feuille>

      <Feuille visible={fusion} onFermer={() => setFusion(false)} titre="Fusionner avec…">
        <ScrollView style={{ maxHeight: 460 }}>
          {autres.map((x) => (
            <LigneMenu key={x.id} icone="document-outline" texte={x.nom} detail={`${dateCourte(x.cree)} · ${nbPages(x.pages.length)}`} onPress={() => fusionnerAvec(x)} />
          ))}
        </ScrollView>
      </Feuille>

      <DemandeNom
        visible={nommer}
        titre="Renommer"
        initial={cible?.nom ?? ''}
        verifier={(n) => (nomPris(n, cible?.id) ? "Un document porte déjà ce nom" : null)}
        onFermer={() => setNommer(false)}
        onValider={async (nom) => { if (cible) await renommer(cible.id, nom); setNommer(false); }}
      />
      <DemandeNom
        visible={nouveauDossier}
        titre="Nouveau dossier"
        initial=""
        verifier={(n) => (dossiers.some((x) => x.toLocaleLowerCase('fr') === n.toLocaleLowerCase('fr')) ? 'Ce dossier existe déjà' : null)}
        indication="Santé, Logement, Administratif…"
        icone="folder-outline"
        libelle="Créer"
        onFermer={() => setNouveauDossier(false)}
        onValider={async (nom) => {
          setNouveauDossier(false);
          await creerDossier(nom);
          if (cible) await rangerDoc(cible.id, nom);
        }}
      />
      <Export doc={cible} action={exporter} onFermer={() => setExporter(null)} />
      {travail && <Attente texte="Fusion…" />}
    </>
  );
}

export const ouvrirDoc = (id: string) => router.push({ pathname: '/doc/[id]', params: { id } });

const s = StyleSheet.create({
  tete: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 24, paddingBottom: 16, marginBottom: 6, borderBottomWidth: 1, borderBottomColor: c.ligne },
  mini: { width: 54, height: 72, borderRadius: r.petit / 1.5, backgroundColor: c.surface2 },
});
