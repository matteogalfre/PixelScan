<div align="center">
  <img src="assets/icon.png" width="140" height="140" alt="PixelScan">
  <h1>PixelScan</h1>
  <p>Un scanner de documents pour Android, 100 % hors ligne.</p>
  <p>L'app n'a pas accès à Internet : vos scans ne quittent jamais le téléphone.</p>
</div>

## Télécharger

[<img src="https://raw.githubusercontent.com/ImranR98/Obtainium/main/assets/graphics/badge_obtainium.png" alt="Get it on Obtainium" height="60">](https://apps.obtainium.imranr.dev/redirect?r=obtainium://add/https://github.com/matteogalfre/PixelScan)
[<img src="https://raw.githubusercontent.com/Kunzisoft/Github-badge/main/get-it-on-github.png" alt="Get it on GitHub" height="60">](https://github.com/matteogalfre/PixelScan/releases/latest)

Obtainium installe les mises à jour directement depuis les releases de ce dépôt. Android 9 ou plus, téléphones arm64. Interface en français.

## Fonctions

- **Scan** : détection du document en direct (réseau de neurones sur le téléphone), photo automatique quand la feuille ne bouge plus, plusieurs pages d'affilée
- **Carte d'identité** : recto et verso réunis à taille réelle sur une page A4
- **Recadrage** à la main (8 poignées, loupe), rotation
- **Rendus** : Original, Auto (ombres retirées), Net N&B, Lumineux ; luminosité et contraste
- **Annoter** : signature dessinée une fois puis posée en un geste, texte (police, gras, textes favoris), date, coche ; deux doigts pour agrandir et pivoter
- **Pages** : glisser pour réordonner, tourner, dupliquer, extraire en document, fusionner deux documents
- **Dossiers** avec icône et couleur pour ranger les documents
- **Outils PDF** (sans perte, texte et liens conservés) : fusionner, organiser les pages (retirer, réordonner, pivoter, extraire), compresser, protéger ou déverrouiller par mot de passe, images en PDF, PDF en images, numéroter les pages
- **Import** de photos et de PDF, ou partage direct vers PixelScan depuis n'importe quelle app
- **Export** PDF (pages A4) ou JPEG, en quatre qualités : partage ou Téléchargements/PixelScan
- **Verrou par empreinte** ; pas d'aperçu des documents dans les apps récentes

## Vie privée

- Aucune permission Internet : l'app ne peut rien envoyer.
- Pas de sauvegarde automatique vers le cloud : les documents restent dans l'espace privé de l'app.
- Permissions demandées : appareil photo, empreinte. Les photos et PDF importés passent par les sélecteurs d'Android, sans accès au stockage.

## Construire

```bash
npm install
scripts/build-apk.sh            # APK signée dans dist/
scripts/build-apk.sh --install  # puis installation sur le téléphone branché
```

La clé de signature vit hors du dépôt (voir l'en-tête de `scripts/build-apk.sh`).

## Licence

GPL-3.0 (voir `LICENSE`).

La détection utilise le modèle de segmentation de [FairScan](https://github.com/pynicolas/fairscan-segmentation-model)
(v1.2.0, GPL-3.0, © The FairScan authors), embarqué tel quel dans
`modules/scanner/android/src/main/assets/fairscan-segmentation-model.tflite`
(SHA-256 `96e14d7e610dd0c27b768b228fbc553b4ec119ebe68f3a3594029a25400691d2`).
