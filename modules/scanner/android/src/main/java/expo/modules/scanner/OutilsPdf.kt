package expo.modules.scanner

import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.cos.COSBase
import com.tom_roush.pdfbox.cos.COSName
import com.tom_roush.pdfbox.io.MemoryUsageSetting
import com.tom_roush.pdfbox.multipdf.PDFMergerUtility
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.PDPageContentStream
import com.tom_roush.pdfbox.pdmodel.encryption.AccessPermission
import com.tom_roush.pdfbox.pdmodel.encryption.StandardProtectionPolicy
import com.tom_roush.pdfbox.pdmodel.font.PDType1Font
import com.tom_roush.pdfbox.pdmodel.graphics.image.JPEGFactory
import com.tom_roush.pdfbox.pdmodel.graphics.image.PDImageXObject
import com.tom_roush.pdfbox.util.Matrix
import java.io.File
import java.io.InputStream
import java.util.IdentityHashMap
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Outils sur des PDF existants, sans les transformer en images : le texte, les liens et
 * le vectoriel restent intacts (fusion, pages, mot de passe, numérotation). Seule la
 * compression touche aux images qu'ils contiennent.
 *
 * Les erreurs remontent avec un code (ERR_PASSWORD, ERR_PDF_READ, ERR_MEMORY) : voir Erreurs.
 */
object OutilsPdf {
  private var pret = false
  @Synchronized private fun init(ctx: Context) { if (!pret) { PDFBoxResourceLoader.init(ctx); pret = true } }

  /** Mémoire de travail de PDFBox : un peu de RAM, puis un fichier temporaire (gros PDF sans manque de mémoire). */
  private fun memoire(ctx: Context): MemoryUsageSetting =
    MemoryUsageSetting.setupMixed(8L shl 20).setTempDir(File(ctx.cacheDir, "pdfbox").apply { mkdirs() })

  private fun ouvrir(ctx: Context, uri: String): InputStream {
    val u = Uri.parse(uri)
    return if (u.scheme == "content") ctx.contentResolver.openInputStream(u) ?: throw java.io.FileNotFoundException(uri)
    else File(u.path ?: uri).inputStream()
  }

  /** Fichier local derrière l'URI, ou null pour un content:// (lu alors en flux). */
  private fun fichier(uri: String): File? {
    val u = Uri.parse(uri)
    return if (u.scheme == "content") null else File(u.path ?: uri)
  }

  private fun charger(ctx: Context, uri: String, motDePasse: String? = null): PDDocument {
    init(ctx)
    return Erreurs.avecCode(Erreurs.LECTURE_PDF) {
      val mdp = motDePasse ?: ""
      val f = fichier(uri)
      if (f != null) PDDocument.load(f, mdp, memoire(ctx))
      else ouvrir(ctx, uri).use { PDDocument.load(it, mdp, memoire(ctx)) }
    }
  }

  private fun ecrire(doc: PDDocument, dest: String): Long {
    val f = File(dest); f.parentFile?.mkdirs()
    doc.save(f)
    return f.length()
  }

  /** Traitement d'un PDF : toute erreur non codée devient ERR_PDF_READ (le PDF source est le suspect). */
  private inline fun <T> traiter(bloc: () -> T): T = Erreurs.avecCode(Erreurs.LECTURE_PDF, bloc)

  fun taille(ctx: Context, uri: String): Long = traiter {
    val f = fichier(uri)
    if (f != null) f.length()
    else ctx.contentResolver.openFileDescriptor(Uri.parse(uri), "r")?.use { it.statSize } ?: -1
  }

  /** Nombre de pages, ou -1 si le PDF est protégé par un mot de passe. */
  fun pages(ctx: Context, uri: String): Int = try {
    traiter { charger(ctx, uri).use { it.numberOfPages } }
  } catch (e: ErreurScanner) {
    if (e.code == Erreurs.MOT_DE_PASSE) -1 else throw e
  }

  fun fusionner(ctx: Context, uris: List<String>, dest: String): Long = traiter {
    init(ctx)
    val m = PDFMergerUtility()
    val flux = ArrayList<InputStream>()
    try {
      for (u in uris) {
        val f = fichier(u)
        if (f != null) m.addSource(f) else m.addSource(ouvrir(ctx, u).also { flux += it })
      }
      File(dest).parentFile?.mkdirs()
      m.destinationFileName = dest
      m.mergeDocuments(memoire(ctx))
    } finally {
      flux.forEach { runCatching { it.close() } }
    }
    File(dest).length()
  }

  /**
   * Nouveau PDF fait des pages choisies, dans l'ordre donné, chacune tournée de `rotation`
   * degrés en plus : sert à retirer, réordonner, pivoter et extraire des pages.
   */
  fun organiser(ctx: Context, uri: String, pages: List<Int>, rotations: List<Int>, dest: String): Long = traiter {
    charger(ctx, uri).use { src ->
      // la source reste ouverte jusqu'à l'écriture : les pages importées y renvoient
      PDDocument(memoire(ctx)).use { sortie ->
        pages.forEachIndexed { i, n ->
          val page = sortie.importPage(src.getPage(n))
          val r = ((page.rotation + (rotations.getOrNull(i) ?: 0)) % 360 + 360) % 360
          page.rotation = r
        }
        ecrire(sortie, dest)
      }
    }
  }

  /** Recompresse les images du PDF (le texte n'est pas touché). niveau : 0 légère, 1 moyenne, 2 forte. */
  fun compresser(ctx: Context, uri: String, niveau: Int, dest: String): Long {
    val (cote, qualite) = when (niveau) { 0 -> 2200 to 0.8f; 1 -> 1600 to 0.65f; else -> 1100 to 0.5f }
    return reduire(ctx, uri, cote, qualite, dest)
  }

  /** Recompresse les images du PDF à `cote` px au plus, en JPEG de qualité `qualite` (0..1). */
  fun reduire(ctx: Context, uri: String, cote: Int, qualite: Float, dest: String): Long = traiter {
    charger(ctx, uri).use { doc ->
      // Indexé par l'objet image lui-même, pas par son nom : chaque page a ses ressources et
      // presque tous les scanners nomment l'image /Im0 sur chaque page.
      val faits = IdentityHashMap<COSBase, PDImageXObject>()
      for (page in doc.pages) {
        val res = page.resources ?: continue
        for (nom in res.xObjectNames.toList()) {
          val x = res.getXObject(nom) as? PDImageXObject ?: continue
          val remplace = faits.getOrPut(x.cosObject) { recompresser(doc, x, cote, qualite) }
          if (remplace !== x) res.put(nom, remplace)
        }
      }
      ecrire(doc, dest)
    }
  }

  /** Version JPEG réduite d'une image, ou l'image d'origine si la nouvelle n'est pas plus légère. */
  private fun recompresser(doc: PDDocument, x: PDImageXObject, cote: Int, qualite: Float): PDImageXObject {
    // masques (stencil) et images 1 bit (fax, N&B) : un JPEG serait faux ou plus lourd
    if (x.isStencil || x.bitsPerComponent == 1) return x
    // image que PDFBox ne sait pas décoder (JBIG2…) : on la garde telle quelle
    val bmp = try { x.image } catch (e: Exception) { null } ?: return x
    var petit: Bitmap? = null
    var opaque: Bitmap? = null
    try {
      val s = cote.toFloat() / max(bmp.width, bmp.height)
      petit = if (s < 1f) Bitmap.createScaledBitmap(
        bmp, max(1, (bmp.width * s).roundToInt()), max(1, (bmp.height * s).roundToInt()), true,
      ) else bmp
      opaque = if (petit.hasAlpha()) {
        val b = Bitmap.createBitmap(petit.width, petit.height, Bitmap.Config.ARGB_8888)
        android.graphics.Canvas(b).apply { drawColor(android.graphics.Color.WHITE); drawBitmap(petit, 0f, 0f, null) }
        b.setHasAlpha(false) // sinon JPEGFactory ajoute un masque de transparence inutile
        b
      } else petit
      // l'encodage JPEG est fait ici : les bitmaps peuvent être libérés juste après
      val jpeg = JPEGFactory.createFromImage(doc, opaque, qualite)
      val avant = x.cosObject.length + (x.cosObject.getCOSStream(COSName.SMASK)?.length ?: 0L)
      return if (jpeg.cosObject.length < avant) jpeg else x
    } finally {
      if (opaque != null && opaque !== petit) opaque.recycle()
      if (petit != null && petit !== bmp) petit.recycle()
      bmp.recycle()
    }
  }

  fun proteger(ctx: Context, uri: String, motDePasse: String, dest: String): Long = traiter {
    charger(ctx, uri).use { doc ->
      val politique = StandardProtectionPolicy(motDePasse, motDePasse, AccessPermission())
      politique.encryptionKeyLength = 256
      doc.protect(politique)
      ecrire(doc, dest)
    }
  }

  fun deverrouiller(ctx: Context, uri: String, motDePasse: String, dest: String): Long = traiter {
    charger(ctx, uri, motDePasse).use { doc ->
      doc.isAllSecurityToBeRemoved = true
      ecrire(doc, dest)
    }
  }

  /**
   * « 1 / 12 » en bas au centre de chaque page, telle qu'on la voit : on se place dans la
   * zone visible (CropBox) et on suit la rotation de la page, pour que le numéro soit en bas
   * et se lise à l'endroit même sur une page tournée.
   */
  fun numeroter(ctx: Context, uri: String, dest: String): Long = traiter {
    charger(ctx, uri).use { doc ->
      val total = doc.numberOfPages
      val police = PDType1Font.HELVETICA
      val taille = 10f
      val marge = 18f
      doc.pages.forEachIndexed { i, page ->
        val b = page.cropBox
        val texte = "${i + 1} / $total"
        val l = police.getStringWidth(texte) / 1000 * taille
        val x0 = b.lowerLeftX; val y0 = b.lowerLeftY
        val x1 = b.upperRightX; val y1 = b.upperRightY
        // /Rotate tourne l'affichage dans le sens horaire : le bas visible est un autre bord
        val position = when ((page.rotation % 360 + 360) % 360) {
          90 -> Matrix.getRotateInstance(Math.PI / 2, x1 - marge, y0 + (b.height - l) / 2)
          180 -> Matrix.getRotateInstance(Math.PI, x0 + (b.width + l) / 2, y1 - marge)
          270 -> Matrix.getRotateInstance(-Math.PI / 2, x0 + marge, y1 - (b.height - l) / 2)
          else -> Matrix(1f, 0f, 0f, 1f, x0 + (b.width - l) / 2, y0 + marge)
        }
        PDPageContentStream(doc, page, PDPageContentStream.AppendMode.APPEND, true, true).use { cs ->
          cs.beginText()
          cs.setFont(police, taille)
          cs.setNonStrokingColor(0.35f, 0.35f, 0.35f)
          cs.setTextMatrix(position)
          cs.showText(texte)
          cs.endText()
        }
      }
      ecrire(doc, dest)
    }
  }
}
