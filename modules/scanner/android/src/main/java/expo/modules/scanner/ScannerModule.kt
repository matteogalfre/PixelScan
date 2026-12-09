package expo.modules.scanner

import android.Manifest
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import expo.modules.interfaces.permissions.Permissions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import java.io.File

class ScannerModule : Module() {
  private val ctx: Context
    get() = appContext.reactContext ?: throw ErreurScanner(Erreurs.CONTEXTE, "React context unavailable")

  // Les AsyncFunction partagent une seule file : les traitements lourds en sortent et tournent
  // en fond, pour qu'un export de 80 pages ne bloque ni les aperçus ni les petites fonctions.
  // Chaque voie ne fait qu'un travail à la fois : pas dix rendus pleine taille en mémoire.
  private val voieLourde = Semaphore(1) // PDF, compression, import de PDF, annotations, carte
  private val voieImages = Semaphore(1) // rendu de page, rotation, import d'image

  /** Exécute hors de la file des modules ; toute erreur repart avec un code (voir Erreurs). */
  private suspend fun <T> enFond(voie: Semaphore?, parDefaut: String, io: Boolean = false, bloc: () -> T): T =
    withContext(if (io) Dispatchers.IO else Dispatchers.Default) {
      try {
        if (voie != null) voie.withPermit { bloc() } else bloc()
      } catch (t: Throwable) {
        throw Erreurs.coder(t, parDefaut)
      }
    }

  override fun definition() = ModuleDefinition {
    Name("Scanner")

    OnCreate {
      // raccourcis de l'icône (« Scanner », « Carte d'identité ») : appel système, hors du démarrage
      appContext.reactContext?.applicationContext?.let { c -> Thread { runCatching { Raccourcis.installer(c) } }.start() }
      // OpenCV et le modèle se chargent au premier besoin (viseur, rendu, détection) : démarrage plus rapide.
      // Photos de prise d'une session précédente : les scans en cours ne survivent pas à un redémarrage.
      appContext.reactContext?.let { c -> runCatching { File(c.cacheDir, "prises").deleteRecursively() } }
    }

    Events("onPartage", "onRaccourci")

    // Pas de vignette des documents dans les apps récentes (Android 13+), sans bloquer
    // les captures d'écran comme le ferait FLAG_SECURE.
    OnActivityEntersForeground {
      if (Build.VERSION.SDK_INT >= 33) appContext.currentActivity?.setRecentsScreenshotEnabled(false)
    }

    // Partage reçu (« Partager → PixelScan ») pendant que l'app tourne déjà
    OnNewIntent { intent ->
      // gardé sur l'activité : si l'app est verrouillée, le JS le lira au déverrouillage (raccourciRecu)
      Raccourcis.type(intent)?.let {
        appContext.currentActivity?.intent = intent
        sendEvent("onRaccourci", mapOf("type" to it))
        return@OnNewIntent
      }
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

    /** Raccourci (icône, tuile) qui a ouvert l'app : « scan », « carte » ou null ; puis oublié. */
    Function("raccourciRecu") {
      val a = appContext.currentActivity ?: return@Function null
      val t = Raccourcis.type(a.intent)
      if (t != null) a.intent = Intent(Intent.ACTION_MAIN)
      t
    }

    /** Dossier privé de l'app où vivent les documents. */
    Function("dossier") { File(ctx.filesDir, "docs").apply { mkdirs() }.absolutePath }

    AsyncFunction("requestPermission") { promise: Promise ->
      Permissions.askForPermissionsWithPermissionsManager(appContext.permissions, promise, Manifest.permission.CAMERA)
    }

    // ---------- fichiers ----------

    AsyncFunction("lireTexte") { chemin: String ->
      Erreurs.avecCode(Erreurs.INCONNUE) {
        val f = File(chemin)
        if (f.exists()) f.readText() else null
      }
    }

    AsyncFunction("ecrireTexte") { chemin: String, texte: String ->
      Erreurs.avecCode(Erreurs.ENREGISTREMENT) {
        val f = File(chemin)
        f.parentFile?.mkdirs()
        val tmp = File(chemin + ".tmp")
        tmp.writeText(texte)
        tmp.renameTo(f)
      }
    }

    AsyncFunction("supprimer") { chemin: String ->
      Erreurs.avecCode(Erreurs.INCONNUE) { File(Rendu.chemin(chemin)).deleteRecursively() }
    }

    AsyncFunction("deplacer") { src: String, dest: String ->
      Erreurs.avecCode(Erreurs.ENREGISTREMENT) {
        val d = File(dest)
        d.parentFile?.mkdirs()
        val s = File(Rendu.chemin(src))
        if (!s.renameTo(d)) {
          if (s.isDirectory) { s.copyRecursively(d, overwrite = true); s.deleteRecursively() }
          else { s.copyTo(d, overwrite = true); s.delete() }
        }
        d.absolutePath
      }
    }

    AsyncFunction("copier") { src: String, dest: String ->
      Erreurs.avecCode(Erreurs.ENREGISTREMENT) {
        val d = File(dest); d.parentFile?.mkdirs()
        File(Rendu.chemin(src)).copyTo(d, overwrite = true)
        d.absolutePath
      }
    }

    // ---------- images ----------

    /** Copie une image (galerie…) dans l'app, à l'endroit ; rend [largeur, hauteur]. */
    AsyncFunction("importer") Coroutine { uri: String, dest: String ->
      enFond(voieImages, Erreurs.INCONNUE) { Rendu.importer(ctx, uri, dest, 4000).toList() }
    }

    /** Coins détectés sur une image, ou null. */
    AsyncFunction("detecter") Coroutine { chemin: String ->
      enFond(null, Erreurs.INCONNUE) {
        // modèle chargé à la première détection s'il ne l'a pas été par le viseur (import de la galerie)
        Segmenteur.init(ctx)
        val bmp = Rendu.charger(ctx, chemin, 2400)
        try {
          Detecteur.detecterPrecis(bmp)?.map { it.toDouble() }
        } finally {
          bmp.recycle()
        }
      }
    }

    AsyncFunction("tourner") Coroutine { src: String, deg: Int, dest: String ->
      enFond(voieImages, Erreurs.INCONNUE) { Rendu.tournerFichier(ctx, src, deg, dest); dest }
    }

    /** Redresse + filtre ; maxCote 0 = pleine résolution. Rend [largeur, hauteur]. */
    AsyncFunction("rendre") Coroutine { src: String, coins: List<Double>?, filtre: String, luminosite: Double,
                                        contraste: Double, maxCote: Int, dest: String, qualite: Int ->
      enFond(voieImages, Erreurs.INCONNUE) {
        Rendu.rendre(
          ctx, src, coins?.let { c -> FloatArray(8) { c[it].toFloat() } },
          filtre, luminosite, contraste, maxCote, dest, qualite,
        ).toList()
      }
    }

    /** Réécrit une image réduite/compressée (export en images). */
    AsyncFunction("compresser") Coroutine { src: String, maxCote: Int, qualite: Int, dest: String ->
      enFond(voieLourde, Erreurs.INCONNUE) {
        val bmp = Rendu.charger(ctx, src, maxCote)
        try { Rendu.ecrireJpeg(bmp, dest, qualite) } finally { bmp.recycle() }
        dest
      }
    }

    AsyncFunction("pdf") Coroutine { pages: List<String>, dest: String, maxCote: Int, qualite: Int ->
      enFond(voieLourde, Erreurs.INCONNUE) {
        Rendu.pdf(ctx, pages, dest, maxCote, qualite)
        File(dest).length()
      }
    }

    /** Pages d'un PDF rendues en JPEG dans `dossier`. */
    AsyncFunction("importerPdf") Coroutine { uri: String, dossier: String, cote: Int ->
      enFond(voieLourde, Erreurs.LECTURE_PDF) { Pdf.importer(ctx, uri, dossier, cote) }
    }

    /** Recto + verso d'une carte sur une page A4. */
    AsyncFunction("composerCarte") Coroutine { recto: String, verso: String, dest: String ->
      enFond(voieLourde, Erreurs.INCONNUE) { Pdf.composerCarte(ctx, recto, verso, dest); dest }
    }

    /** Signature et textes dessinés sur une page. */
    AsyncFunction("annoter") Coroutine { src: String, dest: String, json: String ->
      enFond(voieLourde, Erreurs.INCONNUE) { Annotations.appliquer(ctx, src, dest, json); dest }
    }

    /** Filigrane anti-fraude répété en diagonale, fondu dans l'image. */
    AsyncFunction("filigraner") Coroutine { src: String, dest: String, texte: String ->
      enFond(voieLourde, Erreurs.INCONNUE) { Filigrane.appliquer(ctx, src, dest, texte); dest }
    }

    // ---------- sauvegarde ----------

    AsyncFunction("sauvegarder") Coroutine { racine: String, dest: String, manifeste: String, mdp: String? ->
      enFond(voieLourde, Erreurs.ENREGISTREMENT, io = true) { Sauvegarde.creer(ctx, racine, dest, manifeste, mdp) }
    }
    AsyncFunction("sauvegardeChiffree") Coroutine { uri: String ->
      enFond(null, Erreurs.SAUVEGARDE, io = true) { Sauvegarde.chiffree(ctx, uri) }
    }
    /** Vérifie et décompresse une sauvegarde dans `dossier` ; rend son manifeste (JSON). */
    AsyncFunction("ouvrirSauvegarde") Coroutine { uri: String, dossier: String, mdp: String? ->
      enFond(voieLourde, Erreurs.SAUVEGARDE, io = true) { Sauvegarde.ouvrir(ctx, uri, dossier, mdp) }
    }

    // ---------- outils PDF (sans perte) ----------

    AsyncFunction("tailleFichier") Coroutine { uri: String ->
      enFond(null, Erreurs.LECTURE_PDF, io = true) { OutilsPdf.taille(ctx, uri) }
    }
    AsyncFunction("pdfPages") Coroutine { uri: String ->
      enFond(null, Erreurs.LECTURE_PDF, io = true) { OutilsPdf.pages(ctx, uri) }
    }
    AsyncFunction("pdfFusionner") Coroutine { uris: List<String>, dest: String ->
      enFond(voieLourde, Erreurs.LECTURE_PDF) { OutilsPdf.fusionner(ctx, uris, dest) }
    }
    AsyncFunction("pdfOrganiser") Coroutine { uri: String, pages: List<Int>, rotations: List<Int>, dest: String ->
      enFond(voieLourde, Erreurs.LECTURE_PDF) { OutilsPdf.organiser(ctx, uri, pages, rotations, dest) }
    }
    AsyncFunction("pdfCompresser") Coroutine { uri: String, niveau: Int, dest: String ->
      enFond(voieLourde, Erreurs.LECTURE_PDF) { OutilsPdf.compresser(ctx, uri, niveau, dest) }
    }
    AsyncFunction("pdfReduire") Coroutine { uri: String, cote: Int, qualite: Double, dest: String ->
      enFond(voieLourde, Erreurs.LECTURE_PDF) { OutilsPdf.reduire(ctx, uri, cote, qualite.toFloat(), dest) }
    }
    AsyncFunction("pdfProteger") Coroutine { uri: String, mdp: String, dest: String ->
      enFond(voieLourde, Erreurs.LECTURE_PDF) { OutilsPdf.proteger(ctx, uri, mdp, dest) }
    }
    AsyncFunction("pdfDeverrouiller") Coroutine { uri: String, mdp: String, dest: String ->
      enFond(voieLourde, Erreurs.LECTURE_PDF) { OutilsPdf.deverrouiller(ctx, uri, mdp, dest) }
    }
    AsyncFunction("pdfNumeroter") Coroutine { uri: String, dest: String ->
      enFond(voieLourde, Erreurs.LECTURE_PDF) { OutilsPdf.numeroter(ctx, uri, dest) }
    }

    // ---------- sortie ----------

    Function("partager") { chemins: List<String>, mime: String, titre: String ->
      Erreurs.avecCode(Erreurs.INCONNUE) { Systeme.partager(ctx, chemins.map { Rendu.chemin(it) }, mime, titre) }
    }

    /** Copie dans Téléchargements ; rend « PixelScan/<nom final> » (nom retenu par Android). */
    AsyncFunction("enregistrer") Coroutine { chemin: String, nom: String, mime: String ->
      enFond(null, Erreurs.ENREGISTREMENT, io = true) { Systeme.enregistrer(ctx, Rendu.chemin(chemin), nom, mime) }
    }

    // ---------- réglages ----------

    /** Empreinte SHA-256 (hexadécimal) : le code de l'app n'est jamais gardé en clair. */
    AsyncFunction("hacher") { texte: String ->
      java.security.MessageDigest.getInstance("SHA-256").digest(texte.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }
    }

    /** Sel aléatoire (hexadécimal) tiré au hasard cryptographique. */
    AsyncFunction("aleatoire") { octets: Int ->
      ByteArray(octets).also { java.security.SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
    }

    /** Langue de l'app dans les réglages d'Android (13+), sinon la fiche de l'app. */
    Function("ouvrirLangue") {
      val activite = appContext.currentActivity ?: return@Function false
      val paquet = Uri.fromParts("package", ctx.packageName, null)
      val langue = Intent("android.settings.APP_LOCALE_SETTINGS", paquet)
      val fiche = Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, paquet)
      try {
        activite.startActivity(if (Build.VERSION.SDK_INT >= 33) langue else fiche)
      } catch (_: Exception) {
        activite.startActivity(fiche)
      }
      true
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
