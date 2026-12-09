import { requireNativeModule, requireNativeView } from 'expo';
import type { Ref } from 'react';
import type { NativeSyntheticEvent, ViewProps } from 'react-native';

/** Coins normalisés (0..1) : haut-gauche, haut-droit, bas-droit, bas-gauche. */
export type Coins = [number, number, number, number, number, number, number, number];
export type Filtre = 'original' | 'auto' | 'parfait' | 'lumiere';

export type Detection = { found: boolean; stable: boolean; waiting?: boolean; capturing?: boolean; error?: string };
export type Prise = {
  uri?: string;
  width?: number;
  height?: number;
  corners?: Coins;
  detected?: boolean;
  auto?: boolean;
  error?: string;
};

/** Fichier reçu par « Partager → PixelScan ». */
export type Fichier = { uri: string; nom: string; mime: string };

/** Raccourci de l'icône ou tuile des réglages rapides qui a ouvert l'app. */
export type Raccourci = 'scan' | 'carte';

export type ScannerViewRef = { capture(): Promise<void> };

type Props = ViewProps & {
  ref?: Ref<ScannerViewRef>;
  torch?: boolean;
  autoCapture?: boolean;
  onDetection?: (e: NativeSyntheticEvent<Detection>) => void;
  onCapture?: (e: NativeSyntheticEvent<Prise>) => void;
};

type ScannerNative = {
  dossier(): string;
  requestPermission(): Promise<{ granted: boolean; canAskAgain: boolean }>;
  lireTexte(chemin: string): Promise<string | null>;
  ecrireTexte(chemin: string, texte: string): Promise<boolean>;
  supprimer(chemin: string): Promise<boolean>;
  deplacer(src: string, dest: string): Promise<string>;
  copier(src: string, dest: string): Promise<string>;
  importer(uri: string, dest: string): Promise<[number, number]>;
  detecter(chemin: string): Promise<Coins | null>;
  tourner(src: string, deg: number, dest: string): Promise<string>;
  rendre(
    src: string, coins: Coins | null, filtre: Filtre, luminosite: number, contraste: number,
    maxCote: number, dest: string, qualite: number,
  ): Promise<[number, number]>;
  compresser(src: string, maxCote: number, qualite: number, dest: string): Promise<string>;
  pdf(pages: string[], dest: string, maxCote: number, qualite: number): Promise<number>;
  importerPdf(uri: string, dossier: string, cote: number): Promise<{ chemin: string; largeur: number; hauteur: number }[]>;
  composerCarte(recto: string, verso: string, dest: string): Promise<string>;
  annoter(src: string, dest: string, json: string): Promise<string>;
  tailleFichier(uri: string): Promise<number>;
  pdfPages(uri: string): Promise<number>;
  pdfFusionner(uris: string[], dest: string): Promise<number>;
  pdfOrganiser(uri: string, pages: number[], rotations: number[], dest: string): Promise<number>;
  pdfCompresser(uri: string, niveau: number, dest: string): Promise<number>;
  pdfReduire(uri: string, cote: number, qualite: number, dest: string): Promise<number>;
  pdfProteger(uri: string, mdp: string, dest: string): Promise<number>;
  pdfDeverrouiller(uri: string, mdp: string, dest: string): Promise<number>;
  pdfNumeroter(uri: string, dest: string): Promise<number>;
  partager(chemins: string[], mime: string, titre: string): void;
  partageRecu(): Fichier[];
  raccourciRecu(): Raccourci | null;
  addListener(evt: 'onPartage', f: (e: { fichiers: Fichier[] }) => void): { remove(): void };
  addListener(evt: 'onRaccourci', f: (e: { type: Raccourci }) => void): { remove(): void };
  filigraner(src: string, dest: string, texte: string): Promise<string>;
  sauvegarder(racine: string, dest: string, manifeste: string, mdp: string | null): Promise<number>;
  sauvegardeChiffree(uri: string): Promise<boolean>;
  ouvrirSauvegarde(uri: string, dossier: string, mdp: string | null): Promise<string>;
  enregistrer(chemin: string, nom: string, mime: string): Promise<string>;
  hacher(texte: string): Promise<string>;
  aleatoire(octets: number): Promise<string>;
  ouvrirLangue(): boolean;
};

export const Scanner = requireNativeModule<ScannerNative>('Scanner');
export const ScannerView = requireNativeView<Props>('Scanner');
