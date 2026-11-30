package expo.modules.scanner

import android.Manifest
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import expo.modules.interfaces.permissions.Permissions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class ScannerModule : Module() {
  private val ctx: Context get() = appContext.reactContext ?: throw IllegalStateException("contexte")

  override fun definition() = ModuleDefinition {
    Name("Scanner")

    OnCreate {
      Detecteur.init()
      appContext.reactContext?.let { Segmenteur.init(it) }
    }

    Events("onPartage")

    // Pas de vignette des documents dans les apps récentes (Android 13+), sans bloquer
    // les captures d'écran comme le ferait FLAG_SECURE.
    OnActivityEntersForeground {
      if (Build.VERSION.SDK_INT >= 33) appContext.currentActivity?.setRecentsScreenshotEnabled(false)
    }

    // Partage reçu (« Partager → PixelScan ») pendant que l'app tourne déjà
    OnNewIntent { intent ->
      val f = fichiersPartages(intent)
      if (f.isNotEmpty()) {
        appContext.currentActivity?.intent = intent
        sendEvent("onPartage", mapOf("fichiers" to f))
      }
    }

    /** Fichiers partagés vers l'app au lancement (puis oubliés, pour ne pas les réimporter). */
    Function("partageRecu") {
      val a = appContext.currentActivity ?: return@Function emptyList<Map<String, String>>()
      val f = fichiersPartages(a.intent)
      if (f.isNotEmpty()) a.intent = Intent(Intent.ACTION_MAIN)
      f
    }

    /** Dossier privé de l'app où vivent les documents. */
    Function("dossier") { File(ctx.filesDir, "docs").apply { mkdirs() }.absolutePath }

    AsyncFunction("requestPermission") { promise: Promise ->
      Permissions.askForPermissionsWithPermissionsManager(appContext.permissions, promise, Manifest.permission.CAMERA)
    }

    // ---------- fichiers ----------

    AsyncFunction("lireTexte") { chemin: String ->
      val f = File(chemin)
      if (f.exists()) f.readText() else null
    }

    AsyncFunction("ecrireTexte") { chemin: String, texte: String ->
      val f = File(chemin)
      f.parentFile?.mkdirs()
      val tmp = File(chemin + ".tmp")
      tmp.writeText(texte)
      tmp.renameTo(f)
    }

    AsyncFunction("supprimer") { chemin: String ->
      File(Rendu.chemin(chemin)).deleteRecursively()
    }

    AsyncFunction("deplacer") { src: String, dest: String ->
      val d = File(dest)
      d.parentFile?.mkdirs()
      val s = File(Rendu.chemin(src))
      if (!s.renameTo(d)) { s.copyTo(d, overwrite = true); s.delete() }
      d.absolutePath
    }

    AsyncFunction("copier") { src: String, dest: String ->
      val d = File(dest); d.parentFile?.mkdirs()
      File(Rendu.chemin(src)).copyTo(d, overwrite = true)
      d.absolutePath
    }

    // ---------- images ----------

    /** Copie une image (galerie…) dans l'app, à l'endroit ; rend [largeur, hauteur]. */
    AsyncFunction("importer") { uri: String, dest: String ->
      Rendu.importer(ctx, uri, dest, 4000).toList()
    }

    /** Coins détectés sur une image, ou null. */
    AsyncFunction("detecter") { chemin: String ->
      val bmp = Rendu.charger(ctx, chemin, 1000)
      val r = Detecteur.detecter(bmp)
      bmp.recycle()
      r?.map { it.toDouble() }
    }

    AsyncFunction("tourner") { src: String, deg: Int, dest: String ->
      Rendu.tournerFichier(ctx, src, deg, dest)
      dest
    }

    /** Redresse + filtre ; maxCote 0 = pleine résolution. Rend [largeur, hauteur]. */
    AsyncFunction("rendre") { src: String, coins: List<Double>?, filtre: String, luminosite: Double,
                              contraste: Double, maxCote: Int, dest: String, qualite: Int ->
      Rendu.rendre(
        ctx, src, coins?.let { c -> FloatArray(8) { c[it].toFloat() } },
        filtre, luminosite, contraste, maxCote, dest, qualite,
      ).toList()
    }

    /** Réécrit une image réduite/compressée (export en images). */
    AsyncFunction("compresser") { src: String, maxCote: Int, qualite: Int, dest: String ->
      val bmp = Rendu.charger(ctx, src, maxCote)
      Rendu.ecrireJpeg(bmp, dest, qualite)
      bmp.recycle()
      dest
    }

    AsyncFunction("pdf") { pages: List<String>, dest: String, maxCote: Int, qualite: Int ->
      Rendu.pdf(ctx, pages, dest, maxCote, qualite)
      File(dest).length()
    }

    /** Pages d'un PDF rendues en JPEG dans `dossier`. */
    AsyncFunction("importerPdf") { uri: String, dossier: String, cote: Int ->
      Pdf.importer(ctx, uri, dossier, cote)
    }

    /** Recto + verso d'une carte sur une page A4. */
    AsyncFunction("composerCarte") { recto: String, verso: String, dest: String ->
      Pdf.composerCarte(ctx, recto, verso, dest)
      dest
    }

    /** Signature et textes dessinés sur une page. */
    AsyncFunction("annoter") { src: String, dest: String, json: String ->
      Annotations.appliquer(ctx, src, dest, json)
      dest
    }

    // ---------- outils PDF (sans perte) ----------

    AsyncFunction("tailleFichier") { uri: String -> OutilsPdf.taille(ctx, uri) }
    AsyncFunction("pdfPages") { uri: String -> OutilsPdf.pages(ctx, uri) }
    AsyncFunction("pdfFusionner") { uris: List<String>, dest: String -> OutilsPdf.fusionner(ctx, uris, dest) }
    AsyncFunction("pdfOrganiser") { uri: String, pages: List<Int>, rotations: List<Int>, dest: String ->
      OutilsPdf.organiser(ctx, uri, pages, rotations, dest)
    }
    AsyncFunction("pdfCompresser") { uri: String, niveau: Int, dest: String -> OutilsPdf.compresser(ctx, uri, niveau, dest) }
    AsyncFunction("pdfProteger") { uri: String, mdp: String, dest: String -> OutilsPdf.proteger(ctx, uri, mdp, dest) }
    AsyncFunction("pdfDeverrouiller") { uri: String, mdp: String, dest: String -> OutilsPdf.deverrouiller(ctx, uri, mdp, dest) }
    AsyncFunction("pdfNumeroter") { uri: String, dest: String -> OutilsPdf.numeroter(ctx, uri, dest) }

    // ---------- sortie ----------

    Function("partager") { chemins: List<String>, mime: String, titre: String ->
      Systeme.partager(ctx, chemins.map { Rendu.chemin(it) }, mime, titre)
    }

    AsyncFunction("enregistrer") { chemin: String, nom: String, mime: String ->
      Systeme.enregistrer(ctx, Rendu.chemin(chemin), nom, mime)
    }

    View(ScannerView::class) {
      Events("onDetection", "onCapture")
      Prop("torch") { view: ScannerView, on: Boolean -> view.setTorch(on) }
      Prop("autoCapture") { view: ScannerView, on: Boolean -> view.autoCapture = on }
      AsyncFunction("capture") { view: ScannerView -> view.capture() }
    }
  }

  @Suppress("DEPRECATION")
  private fun fichiersPartages(intent: Intent?): List<Map<String, String>> {
    if (intent == null) return emptyList()
    val uris: List<Uri> = when (intent.action) {
      Intent.ACTION_SEND -> listOfNotNull(
        if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        else intent.getParcelableExtra(Intent.EXTRA_STREAM)
      )
      Intent.ACTION_SEND_MULTIPLE ->
        (if (Build.VERSION.SDK_INT >= 33) intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
        else intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM)) ?: emptyList()
      Intent.ACTION_VIEW -> listOfNotNull(intent.data)
      else -> emptyList()
    }
    return uris.map { u ->
      var nom = u.lastPathSegment ?: "Document"
      var mime = ctx.contentResolver.getType(u) ?: intent.type ?: ""
      try {
        ctx.contentResolver.query(u, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
          if (c.moveToFirst()) c.getString(0)?.let { nom = it }
        }
      } catch (_: Throwable) {}
      if (mime.isEmpty() && nom.endsWith(".pdf", true)) mime = "application/pdf"
      mapOf("uri" to u.toString(), "nom" to nom, "mime" to mime)
    }
  }
}
