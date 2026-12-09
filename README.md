<div align="center">
  <img src="assets/icon.png" width="140" height="140" alt="PixelScan icon">
  <h1>PixelScan for Android</h1>
  <p>A document scanner that never goes online: the app has no internet permission, so your scans never leave your phone.</p>
  <p>Live page detection, signatures, and PDF tools that keep text and links intact. No account, no ads, no cloud.</p>

  <img alt="License" src="https://img.shields.io/github/license/matteogalfre/PixelScan?color=6274ff&style=flat-square">
  <img alt="Last commit" src="https://img.shields.io/github/last-commit/matteogalfre/PixelScan?color=6274ff&style=flat-square">
  <img alt="Android" src="https://img.shields.io/badge/platform-Android%209+-6274ff?style=flat-square">
</div>

Most scanner apps want an account, upload your pages to a cloud, or stamp a watermark on them. PixelScan does the whole job on the phone: it finds the page, straightens it, cleans it up for printing, and turns it into a PDF you can sign, merge or protect.

<p align="center">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/1-documents.png" width="160" alt="Documents and folders">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/2-pages.png" width="160" alt="Pages of a document">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/3-annotate.png" width="160" alt="Signature and date on a page">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/4-tools.png" width="160" alt="PDF tools">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/5-merge.png" width="160" alt="Merging PDFs">
</p>

## Download

[<img src="https://raw.githubusercontent.com/ImranR98/Obtainium/main/assets/graphics/badge_obtainium.png" alt="Get it on Obtainium" height="60">](https://apps.obtainium.imranr.dev/redirect?r=obtainium://add/https://github.com/matteogalfre/PixelScan)
[<img src="https://raw.githubusercontent.com/Kunzisoft/Github-badge/main/get-it-on-github.png" alt="Get it on GitHub" height="60">](https://github.com/matteogalfre/PixelScan/releases/latest)

Obtainium keeps the app up to date straight from this repository's releases. Android 9 or newer, arm64 phones. In English and French: the app follows your phone's language, or the language you pick for PixelScan in Android settings.

## Features

- [x] Live page detection by a small neural network running on the phone, several pages in a row
- [x] Manual capture by default, or automatic capture once the page stops moving
- [x] ID card mode: front and back at real size on one A4 page
- [x] Crop by hand (8 handles and a magnifier), rotate
- [x] Filters: Original, Auto (shadows removed), Sharp B&W (pure white paper, ready to print), Bright, plus brightness and contrast
- [x] Pinch or double tap to zoom on a page
- [x] Draw your signature once and place it in one gesture, add text, the date or a check mark, two fingers to resize and rotate
- [x] Redact: black or white boxes over an IBAN or a number, burned into the page so nothing is left underneath
- [x] Reorder, rotate, duplicate and extract pages, merge two documents
- [x] Folders with an icon and a color
- [x] PDF tools that keep text and links: merge, organize pages, compress, add or remove a password, images to PDF, PDF to images, page numbers
- [x] Import photos and PDFs, or share them to PixelScan from any app
- [x] Export as PDF (A4 pages) or JPEG in four quality levels, to share or save in Downloads/PixelScan
- [x] Maximum file size for PDFs (500 KB, 1 MB, 2 MB, 5 MB), for sites that reject large files
- [x] Anti-fraud watermark: "Copy for agency X, 12/09/2026" written across every page of the copy you send
- [x] Select several documents to share, file, merge or delete them at once
- [x] Bin: deleted documents stay 30 days, with Undo right after deleting
- [x] Backup of all documents in one file (ZIP, or encrypted with a password), and restore on another phone
- [x] Shortcuts: long press the icon for Scan or ID card, and a Scan tile in quick settings
- [x] App lock with your phone's fingerprint or PIN, or a PixelScan code, and no document preview in recent apps

## Privacy

- No internet permission: the app cannot send anything.
- No automatic cloud backup: documents stay in the app's private storage.
- Permissions: camera and fingerprint. Imported photos and PDFs go through Android's pickers, with no storage access.

## Run it from source

```bash
npm install
scripts/build-apk.sh            # signed APK in dist/
scripts/build-apk.sh --install  # then install it on the connected phone
```

The signing key lives outside the repository (see the header of `scripts/build-apk.sh`).

## Feedback and contributions

***All contributions are very welcome!*** Bug reports, ideas, translations, design tweaks, pull requests.

- Found a bug or have an idea? [Open an issue](https://github.com/matteogalfre/PixelScan/issues/new/choose).
- Want to add your language? Open an issue and I'll point you to the strings. All the UI text goes through `src/lib/i18n.ts`.
- Sending code? Fork the repo, branch from `main`, keep the change focused, and open a pull request. For bigger changes, open an issue first so we can agree on the approach.

The full guide is in [CONTRIBUTING.md](https://github.com/matteogalfre/.github/blob/main/CONTRIBUTING.md). If PixelScan is useful to you, a ⭐ on the repo helps other people find it.

## Credits

Edge detection uses the [FairScan](https://github.com/pynicolas/fairscan-segmentation-model) segmentation model (v1.2.0, GPL-3.0, © The FairScan authors), bundled unchanged in `modules/scanner/android/src/main/assets/fairscan-segmentation-model.tflite` (SHA-256 `96e14d7e610dd0c27b768b228fbc553b4ec119ebe68f3a3594029a25400691d2`). Image processing by [OpenCV](https://opencv.org), PDF tools by [PdfBox-Android](https://github.com/TomRoush/PdfBox-Android), the model runs on [LiteRT](https://ai.google.dev/edge/litert) and the camera on [CameraX](https://developer.android.com/media/camera/camerax) (all Apache 2.0).

## License

PixelScan is licensed under the [GNU General Public License v3](LICENSE): you can use, study, change and share it, as long as your version stays open too.
