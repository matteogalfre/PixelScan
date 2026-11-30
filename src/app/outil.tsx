import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, ToastAndroid, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Scanner } from '../../modules/scanner';
import { GrillePages, type Tuile } from '../components/GrillePages';
import { Attente, Bouton, Entete, Rond, Segment, T } from '../components/ui';
import { fichier } from '../lib/docs';
import { choisirPdf, OUTILS, sansExtension, sortie, taille, type Entree, type IdOutil, type Resultat } from '../lib/outils';
import { importerPdfs } from '../lib/scan';
import { c, f, r } from '../theme';

/** Un outil PDF : choisir le(s) fichier(s), régler, produire, puis enregistrer / partager / ouvrir. */
export default function Outil() {
  const { id } = useLocalSearchParams<{ id: IdOutil }>();
  const outil = OUTILS.find((o) => o.id === id)!;
  const ins = useSafeAreaInsets();
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const [attente, setAttente] = useState<string | null>(null);
  const [fige, setFige] = useState(false);

  const lancer = async (texte: string, f: () => Promise<Resultat | null>) => {
    setAttente(texte);
    try {
      const r = await f();
      if (r) setResultat(r);
    } catch (e) {
      const m = (e as Error).message ?? '';
      ToastAndroid.show(/password/i.test(m) ? 'Mot de passe incorrect' : `Échec : ${m}`, ToastAndroid.LONG);
    } finally {
      setAttente(null);
    }
  };

  return (
    <View style={s.plein}>
      <Entete onRetour={() => router.back()} titre={outil.titre} sousTitre={outil.detail} />
      <ScrollView scrollEnabled={!fige} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: ins.bottom + 30 }} keyboardShouldPersistTaps="handled">
        {resultat ? (
          <VueResultat r={resultat} onRecommencer={() => setResultat(null)} />
        ) : id === 'fusionner' ? <Fusionner lancer={lancer} />
          : id === 'organiser' ? <Organiser lancer={lancer} setAttente={setAttente} onGlisse={setFige} />
          : id === 'compresser' ? <Compresser lancer={lancer} />
          : id === 'proteger' || id === 'deverrouiller' ? <MotDePasse proteger={id === 'proteger'} lancer={lancer} />
          : id === 'images-pdf' ? <ImagesPdf lancer={lancer} onGlisse={setFige} />
          : id === 'pdf-images' ? <PdfImages lancer={lancer} />
          : <UnPdf libelle="Numéroter les pages" lancer={lancer} faire={async (e) => {
              const dest = sortie(`${sansExtension(e.nom)} numéroté.pdf`);
              return { chemin: dest, nom: dest.split('/').pop()!, taille: await Scanner.pdfNumeroter(e.uri, dest), mime: 'application/pdf' };
            }} />}
      </ScrollView>
      {attente && <Attente texte={attente} />}
    </View>
  );
}

type Lancer = (texte: string, f: () => Promise<Resultat | null>) => Promise<void>;

// ---------- éléments communs ----------

function Choisir({ texte, onPress, icone = 'document-outline' }: { texte: string; onPress: () => void; icone?: string }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.choisir, pressed && { opacity: 0.7 }]}>
      <View style={s.choisirRond}><Ionicons name={icone as any} size={30} color={c.accent} /></View>
      <T v="sous">{texte}</T>
      <T v="petit">Rien ne quitte le téléphone</T>
    </Pressable>
  );
}

function Fichier({ e, droite }: { e: Entree; droite?: ReactNode }) {
  return (
    <View style={s.fichier}>
      <View style={s.fichierIcone}><Ionicons name="document-text" size={22} color={c.danger} /></View>
      <View style={{ flex: 1 }}>
        <T style={{ fontFamily: f.demi }} numberOfLines={1}>{e.nom}</T>
        <T v="petit">{taille(e.taille)}</T>
      </View>
      {droite}
    </View>
  );
}

function UnPdf({ libelle, lancer, faire }: { libelle: string; lancer: Lancer; faire: (e: Entree) => Promise<Resultat> }) {
  const [e, setE] = useState<Entree | null>(null);
  if (!e) return <Choisir texte="Choisir un PDF" onPress={async () => setE((await choisirPdf())[0] ?? null)} />;
  return (
    <>
      <Fichier e={e} droite={<Rond nom="close" onPress={() => setE(null)} />} />
      <Bouton texte={libelle} onPress={() => lancer('Traitement…', () => faire(e))} />
    </>
  );
}

// ---------- outils ----------

function Fusionner({ lancer }: { lancer: Lancer }) {
  const [liste, setListe] = useState<Entree[]>([]);
  const ajouter = async () => setListe([...liste, ...(await choisirPdf(true))]);
  const bouger = (i: number, d: number) => {
    const l = [...liste]; const [x] = l.splice(i, 1); l.splice(Math.max(0, Math.min(l.length, i + d)), 0, x); setListe(l);
  };
  if (liste.length === 0) return <Choisir texte="Choisir des PDF" onPress={ajouter} />;
  return (
    <>
      <T v="petit">Le PDF final suit cet ordre. Texte et liens restent intacts.</T>
      {liste.map((e, i) => (
        <Fichier key={`${e.uri}${i}`} e={e} droite={
          <View style={{ flexDirection: 'row' }}>
            <Rond nom="chevron-up" disabled={i === 0} onPress={() => bouger(i, -1)} libelle="Monter" />
            <Rond nom="chevron-down" disabled={i === liste.length - 1} onPress={() => bouger(i, 1)} libelle="Descendre" />
            <Rond nom="close" onPress={() => setListe(liste.filter((_, k) => k !== i))} libelle="Retirer" />
          </View>
        } />
      ))}
      <Bouton texte="Ajouter d'autres PDF" icone="add" variante="secondaire" compact onPress={ajouter} />
      <Bouton
        texte={`Fusionner ${liste.length} PDF`}
        icone="git-merge-outline"
        onPress={() => liste.length >= 2
          ? lancer('Fusion…', async () => {
              const dest = sortie(`${sansExtension(liste[0].nom)} (fusion).pdf`);
              return { chemin: dest, nom: dest.split('/').pop()!, taille: await Scanner.pdfFusionner(liste.map((x) => x.uri), dest), mime: 'application/pdf' };
            })
          : ToastAndroid.show('Ajoutez au moins deux PDF', ToastAndroid.SHORT)}
      />
    </>
  );
}

type PagePdf = Tuile & { page: number; rotation: number };

function Organiser({ lancer, setAttente, onGlisse }: { lancer: Lancer; setAttente: (t: string | null) => void; onGlisse: (g: boolean) => void }) {
  const ins = useSafeAreaInsets();
  const [e, setE] = useState<Entree | null>(null);
  const [pages, setPages] = useState<PagePdf[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());

  const ouvrir = async () => {
    const x = (await choisirPdf())[0];
    if (!x) return;
    setAttente('Lecture des pages…');
    try {
      const n = await Scanner.pdfPages(x.uri);
      if (n < 0) { ToastAndroid.show('Ce PDF est protégé : retirez d’abord son mot de passe', ToastAndroid.LONG); return; }
      const rendus = await Scanner.importerPdf(x.uri, `${sortie('apercu')}`, 420);
      setPages(rendus.map((p, i) => ({ id: `p${i}`, miniature: p.chemin, page: i, rotation: 0 })));
      setSel(new Set());
      setE(x);
    } finally {
      setAttente(null);
    }
  };

  if (!e) return <Choisir texte="Choisir un PDF" onPress={ouvrir} />;

  const cibles = sel.size ? pages.filter((p) => sel.has(p.id)) : pages;
  const basculer = (p: PagePdf) => { const n = new Set(sel); n.has(p.id) ? n.delete(p.id) : n.add(p.id); setSel(n); };
  const pivoter = () => setPages(pages.map((p) => (cibles.includes(p) ? { ...p, rotation: (p.rotation + 90) % 360 } : p)));
  const retirer = () => { if (sel.size === pages.length) return; setPages(pages.filter((p) => !sel.has(p.id))); setSel(new Set()); };
  const produire = (liste: PagePdf[], suffixe: string) => lancer('Enregistrement…', async () => {
    const dest = sortie(`${sansExtension(e.nom)}${suffixe}.pdf`);
    const t = await Scanner.pdfOrganiser(e.uri, liste.map((p) => p.page), liste.map((p) => p.rotation), dest);
    return { chemin: dest, nom: dest.split('/').pop()!, taille: t, mime: 'application/pdf' };
  });

  return (
    <View style={{ marginHorizontal: -16, minHeight: 500 }}>
      <View style={{ paddingHorizontal: 16, gap: 10 }}>
        <Fichier e={e} droite={<Rond nom="close" onPress={() => { setE(null); setPages([]); }} />} />
        <T v="petit">Touchez pour cocher · appui long pour déplacer · {pages.length} page{pages.length > 1 ? 's' : ''}</T>
        <View style={s.actions}>
          <Bouton texte={sel.size ? `Pivoter (${sel.size})` : 'Tout pivoter'} icone="refresh-outline" variante="secondaire" compact onPress={pivoter} style={{ flex: 1 }} />
          <Bouton texte={sel.size === pages.length ? 'Aucune' : 'Toutes'} variante="secondaire" compact onPress={() => setSel(sel.size === pages.length ? new Set() : new Set(pages.map((p) => p.id)))} style={{ flex: 1 }} />
        </View>
        {sel.size > 0 && (
          <View style={s.actions}>
            <Bouton texte={`Retirer (${sel.size})`} icone="trash-outline" variante="danger" compact onPress={retirer} style={{ flex: 1 }} />
            <Bouton texte={`Extraire (${sel.size})`} icone="exit-outline" variante="secondaire" compact onPress={() => produire(pages.filter((p) => sel.has(p.id)), ' (extrait)')} style={{ flex: 1 }} />
          </View>
        )}
      </View>
      <View style={{ height: Math.ceil(pages.length / 3) * 170 + 40 }}>
        <GrillePages pages={pages} colonnes={3} selection={sel} onOuvrir={basculer} onReordonner={setPages} basDePage={20} onGlisse={onGlisse} />
      </View>
      <View style={{ paddingHorizontal: 16, paddingBottom: ins.bottom }}>
        <Bouton texte="Enregistrer le PDF" icone="checkmark" onPress={() => produire(pages, ' (modifié)')} />
      </View>
    </View>
  );
}

function Compresser({ lancer }: { lancer: Lancer }) {
  const [niveau, setNiveau] = useState<'0' | '1' | '2'>('1');
  const aide = { '0': 'Images à peine retouchées : pour imprimer.', '1': 'Le bon compromis pour un mail.', '2': 'Le plus léger, lisible à l’écran.' };
  return (
    <>
      <T v="label">Niveau</T>
      <Segment options={[{ id: '0', libelle: 'Légère' }, { id: '1', libelle: 'Moyenne' }, { id: '2', libelle: 'Forte' }]} valeur={niveau} onChange={setNiveau} />
      <T v="petit">{aide[niveau]} Le texte n'est pas touché, seules les images sont réduites.</T>
      <UnPdf
        libelle="Compresser"
        lancer={lancer}
        faire={async (e) => {
          const dest = sortie(`${sansExtension(e.nom)} (compressé).pdf`);
          const t = await Scanner.pdfCompresser(e.uri, Number(niveau), dest);
          return { chemin: dest, nom: dest.split('/').pop()!, taille: t, avant: e.taille, mime: 'application/pdf' };
        }}
      />
    </>
  );
}

function MotDePasse({ proteger, lancer }: { proteger: boolean; lancer: Lancer }) {
  const [mdp, setMdp] = useState('');
  const [mdp2, setMdp2] = useState('');
  const [voir, setVoir] = useState(false);
  const erreur = proteger && mdp2.length > 0 && mdp !== mdp2 ? 'Les deux mots de passe diffèrent' : null;
  const ok = mdp.length >= (proteger ? 4 : 1) && (!proteger || mdp === mdp2);
  return (
    <>
      <Champ valeur={mdp} onChange={setMdp} indication={proteger ? 'Nouveau mot de passe (4 caractères min.)' : 'Mot de passe actuel'} secret={!voir}
        droite={<Rond nom={voir ? 'eye-off-outline' : 'eye-outline'} onPress={() => setVoir(!voir)} libelle="Afficher le mot de passe" />} />
      {proteger && <Champ valeur={mdp2} onChange={setMdp2} indication="Le même, une seconde fois" secret={!voir} />}
      {erreur && <T v="petit" style={{ color: c.danger }}>{erreur}</T>}
      {proteger && <T v="petit">Sans ce mot de passe, le PDF ne pourra plus être ouvert : PixelScan ne le garde pas.</T>}
      {ok ? (
        <UnPdf
          libelle={proteger ? 'Protéger' : 'Retirer le mot de passe'}
          lancer={lancer}
          faire={async (e) => {
            const dest = sortie(`${sansExtension(e.nom)}${proteger ? ' (protégé)' : ''}.pdf`);
            const t = proteger ? await Scanner.pdfProteger(e.uri, mdp, dest) : await Scanner.pdfDeverrouiller(e.uri, mdp, dest);
            return { chemin: dest, nom: dest.split('/').pop()!, taille: t, mime: 'application/pdf' };
          }}
        />
      ) : null}
    </>
  );
}

function ImagesPdf({ lancer, onGlisse }: { lancer: Lancer; onGlisse: (g: boolean) => void }) {
  const [images, setImages] = useState<Tuile[]>([]);
  const ajouter = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, quality: 1 });
    if (!r.canceled) setImages([...images, ...r.assets.map((a, i) => ({ id: `${Date.now()}${i}`, miniature: a.uri }))]);
  };
  if (images.length === 0) return <Choisir texte="Choisir des photos" icone="images-outline" onPress={ajouter} />;
  return (
    <View style={{ marginHorizontal: -16 }}>
      <View style={{ paddingHorizontal: 16, gap: 10 }}>
        <T v="petit">Appui long pour changer l'ordre · une photo par page A4</T>
      </View>
      <View style={{ height: Math.ceil(images.length / 3) * 170 + 40 }}>
        <GrillePages pages={images} colonnes={3} onOuvrir={(p) => setImages(images.filter((x) => x.id !== p.id))} onReordonner={setImages} basDePage={20} onGlisse={onGlisse} />
      </View>
      <View style={{ paddingHorizontal: 16, gap: 10 }}>
        <T v="petit">Touchez une photo pour la retirer.</T>
        <Bouton texte="Ajouter des photos" icone="add" variante="secondaire" compact onPress={ajouter} />
        <Bouton
          texte={`Créer le PDF (${images.length} page${images.length > 1 ? 's' : ''})`}
          icone="document-outline"
          onPress={() => lancer('Création du PDF…', async () => {
            const dest = sortie(`Photos ${new Date().toLocaleDateString('fr-FR').replace(/\//g, '-')}.pdf`);
            await Scanner.pdf(images.map((x) => x.miniature), dest, 2400, 88);
            return { chemin: dest, nom: dest.split('/').pop()!, taille: await Scanner.tailleFichier(dest), mime: 'application/pdf' };
          })}
        />
      </View>
    </View>
  );
}

function PdfImages({ lancer }: { lancer: Lancer }) {
  return (
    <UnPdf
      libelle="Convertir en images"
      lancer={lancer}
      faire={async (e) => {
        const dossier = sortie(sansExtension(e.nom));
        const rendus = await Scanner.importerPdf(e.uri, dossier, 2400);
        const fichiers: string[] = [];
        for (let i = 0; i < rendus.length; i++) {
          const dest = `${dossier}/${sansExtension(e.nom)}_${i + 1}.jpg`;
          fichiers.push(await Scanner.deplacer(rendus[i].chemin, dest));
        }
        let total = 0;
        for (const x of fichiers) total += await Scanner.tailleFichier(x);
        return { chemin: fichiers[0], nom: `${fichiers.length} image${fichiers.length > 1 ? 's' : ''}`, taille: total, mime: 'image/jpeg', plusieurs: fichiers };
      }}
    />
  );
}

function Champ({ valeur, onChange, indication, secret, droite }: { valeur: string; onChange: (v: string) => void; indication: string; secret?: boolean; droite?: ReactNode }) {
  return (
    <View style={s.champCadre}>
      <Ionicons name="key-outline" size={19} color={c.doux} />
      <TextInput
        value={valeur}
        onChangeText={onChange}
        placeholder={indication}
        placeholderTextColor={c.pale}
        secureTextEntry={secret}
        autoCapitalize="none"
        autoCorrect={false}
        selectionColor={c.accent}
        cursorColor={c.accent}
        style={s.champ}
      />
      {droite}
    </View>
  );
}

// ---------- résultat ----------

function VueResultat({ r, onRecommencer }: { r: Resultat; onRecommencer: () => void }) {
  const [fait, setFait] = useState<string | null>(null);
  const fichiers = r.plusieurs ?? [r.chemin];
  const gain = r.avant && r.avant > 0 ? Math.round((1 - r.taille / r.avant) * 100) : null;

  const enregistrer = async () => {
    try {
      let ou = '';
      for (const x of fichiers) ou = await Scanner.enregistrer(x, x.split('/').pop()!, r.mime);
      setFait(fichiers.length > 1 ? `${fichiers.length} fichiers dans Téléchargements/PixelScan` : ou);
    } catch (e) {
      ToastAndroid.show(`Échec : ${(e as Error).message}`, ToastAndroid.LONG);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      <View style={s.resultat}>
        <View style={s.okRond}><Ionicons name="checkmark" size={34} color={c.fond} /></View>
        <T v="sous" style={{ textAlign: 'center' }} numberOfLines={2}>{r.nom}</T>
        <T v="petit" style={{ fontSize: 15 }}>
          {r.avant ? `${taille(r.avant)} → ${taille(r.taille)}${gain !== null ? ` (${gain > 0 ? '−' : '+'}${Math.abs(gain)} %)` : ''}` : taille(r.taille)}
        </T>
        {r.mime.startsWith('image/') && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {fichiers.slice(0, 12).map((x) => <Image key={x} source={fichier(x)} style={s.vignette} contentFit="cover" />)}
          </ScrollView>
        )}
      </View>
      {fait && <T v="petit" style={{ color: c.menthe, textAlign: 'center' }}>Enregistré : {fait}</T>}
      <Bouton texte="Enregistrer dans Téléchargements" icone="download-outline" onPress={enregistrer} />
      <Bouton texte="Partager" icone="share-social-outline" variante="secondaire" onPress={() => Scanner.partager(fichiers, r.mime, r.nom)} />
      {r.mime === 'application/pdf' && (
        <Bouton
          texte="Ouvrir dans PixelScan"
          icone="albums-outline"
          variante="secondaire"
          onPress={async () => {
            const { dernier } = await importerPdfs([{ uri: r.chemin, nom: r.nom }]);
            if (dernier) router.replace({ pathname: '/doc/[id]', params: { id: dernier } });
          }}
        />
      )}
      <Pressable onPress={onRecommencer} style={{ alignSelf: 'center', padding: 8 }}>
        <T v="petit" style={{ color: c.accent }}>Recommencer avec un autre fichier</T>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  plein: { flex: 1, backgroundColor: c.fond },
  choisir: { alignItems: 'center', gap: 8, paddingVertical: 44, borderRadius: r.grand, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.pale, marginTop: 10 },
  choisirRond: { width: 68, height: 68, borderRadius: 34, backgroundColor: 'rgba(98,116,255,0.14)', alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  fichier: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.surface, borderRadius: r.moyen, padding: 12, borderWidth: 1, borderColor: c.ligne },
  fichierIcone: { width: 42, height: 42, borderRadius: 12, backgroundColor: 'rgba(255,107,107,0.12)', alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: 10 },
  champCadre: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.surface, borderRadius: 16, paddingLeft: 14, borderWidth: 1.5, borderColor: c.ligne },
  champ: { flex: 1, color: c.texte, fontFamily: f.moyen, fontSize: 16, paddingVertical: 13 },
  resultat: { alignItems: 'center', gap: 8, backgroundColor: c.surface, borderRadius: r.grand, padding: 24, borderWidth: 1, borderColor: c.ligne },
  okRond: { width: 64, height: 64, borderRadius: 32, backgroundColor: c.menthe, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  vignette: { width: 64, height: 86, borderRadius: 8, backgroundColor: c.surface2 },
});
