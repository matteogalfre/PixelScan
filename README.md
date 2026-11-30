# PixelScan

Scanner de documents pour Android, 100 % hors ligne : l'app n'a pas accès à Internet.

- Détection du document en direct, prise automatique quand la feuille ne bouge plus
- Recadrage à la main (8 poignées, loupe), rotation
- Rendus : Original, Auto (ombres retirées), Net N&B, Lumineux ; luminosité et contraste
- Export PDF (pages A4) ou JPEG, quatre niveaux de qualité, partage ou Téléchargements
- Verrou par empreinte

## Licence

GPL-3.0 (voir `LICENSE`).

La détection utilise le modèle de segmentation de [FairScan](https://github.com/pynicolas/fairscan-segmentation-model)
(v1.2.0, GPL-3.0, © The FairScan authors), embarqué tel quel dans
`modules/scanner/android/src/main/assets/fairscan-segmentation-model.tflite`
(SHA-256 `96e14d7e610dd0c27b768b228fbc553b4ec119ebe68f3a3594029a25400691d2`).
