package expo.modules.scanner

import android.Manifest
import android.content.Context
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
}
