<div align="center">
  <img src="docs/banner.png" alt="PixelScan, the offline document scanner for Android">
</div>

<br>

PixelScan is a document scanner for Android that works fully offline. The app has no internet permission, so your scans never leave your phone.

## Download

[<img src="https://raw.githubusercontent.com/ImranR98/Obtainium/main/assets/graphics/badge_obtainium.png" alt="Get it on Obtainium" height="60">](https://apps.obtainium.imranr.dev/redirect?r=obtainium://add/https://github.com/matteogalfre/PixelScan)
[<img src="https://raw.githubusercontent.com/Kunzisoft/Github-badge/main/get-it-on-github.png" alt="Get it on GitHub" height="60">](https://github.com/matteogalfre/PixelScan/releases/latest)

Obtainium installs updates straight from this repository's releases. Android 9 or later, arm64 phones. Available in English and French: the app follows your phone's language, or the language you pick for PixelScan in Android settings.

## Screenshots

<p align="center">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/1-documents.png" width="19%" alt="Documents">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/2-pages.png" width="19%" alt="Pages of a document">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/3-annotate.png" width="19%" alt="Signature and date on a page">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/4-tools.png" width="19%" alt="PDF tools">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/5-merge.png" width="19%" alt="Merging PDFs">
</p>

## Features

- **Scan**: live document detection (a small neural network running on the phone), automatic capture once the page stops moving, several pages in a row
- **ID card**: front and back combined at real size on one A4 page
- **Crop** by hand (8 handles and a magnifier), rotate
- **Filters**: Original, Auto (shadows removed), Sharp B&W, Bright, plus brightness and contrast
- **Annotate**: draw your signature once and place it in one gesture, add text (font, bold, favorite texts), the date or a check mark, two fingers to resize and rotate
- **Pages**: drag to reorder, rotate, duplicate, extract as a new document, merge two documents
- **Folders** with an icon and a color to keep documents tidy
- **PDF tools** (lossless, text and links kept): merge, organize pages (remove, reorder, rotate, extract), compress, add or remove a password, images to PDF, PDF to images, page numbers
- **Import** photos and PDFs, or share them to PixelScan from any app
- **Export** as PDF (A4 pages) or JPEG in four quality levels, to share or save in Downloads/PixelScan
- **Fingerprint lock**, and no document preview in recent apps

## Privacy

- No internet permission: the app cannot send anything.
- No automatic cloud backup: documents stay in the app's private storage.
- Permissions: camera and fingerprint. Imported photos and PDFs go through Android's pickers, with no storage access.

## Contributing

Contributions are very welcome, big or small: bug reports, ideas, translations, design tweaks, pull requests.

- Found a bug or have an idea? [Open an issue](https://github.com/matteogalfre/PixelScan/issues/new/choose).
- Want to add your language? Open an issue and I'll point you to the strings. All the UI text goes through `src/lib/i18n.ts`.
- Sending code? Fork the repo, branch from `main`, keep the change focused, and open a pull request. For bigger changes, open an issue first so we can agree on the approach.

The full guide is in [CONTRIBUTING.md](https://github.com/matteogalfre/.github/blob/main/CONTRIBUTING.md). If PixelScan is useful to you, a ⭐ on the repo helps other people find it.

## Build

```bash
npm install
scripts/build-apk.sh            # signed APK in dist/
scripts/build-apk.sh --install  # then install it on the connected phone
```

The signing key lives outside the repository (see the header of `scripts/build-apk.sh`).

## License

GPL-3.0 (see `LICENSE`).

Edge detection uses the [FairScan](https://github.com/pynicolas/fairscan-segmentation-model) segmentation model
(v1.2.0, GPL-3.0, © The FairScan authors), bundled unchanged in
`modules/scanner/android/src/main/assets/fairscan-segmentation-model.tflite`
(SHA-256 `96e14d7e610dd0c27b768b228fbc553b4ec119ebe68f3a3594029a25400691d2`).
