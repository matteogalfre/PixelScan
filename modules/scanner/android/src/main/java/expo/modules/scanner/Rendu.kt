package expo.modules.scanner

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.net.Uri
import androidx.exifinterface.media.ExifInterface
import org.opencv.android.Utils
import org.opencv.core.Core
import org.opencv.core.CvType
import org.opencv.core.Mat
import org.opencv.core.MatOfFloat
import org.opencv.core.MatOfInt
import org.opencv.core.Size
import org.opencv.imgproc.Imgproc
import org.opencv.core.MatOfByte
import org.opencv.imgcodecs.Imgcodecs
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

/** Lecture des images, filtres de document et écriture JPEG / PDF. */
object Rendu {

  fun chemin(uri: String): String = Uri.parse(uri).path ?: uri

  private fun ouvrir(ctx: Context, uri: String): InputStream {
    val u = Uri.parse(uri)
    return if (u.scheme == "content") ctx.contentResolver.openInputStream(u) ?: throw java.io.FileNotFoundException(uri)
    else File(u.path ?: uri).inputStream()
  }

  /**
   * Charge une image à l'endroit (EXIF appliqué), réduite à maxCote si demandé.
   * Fichier absent ou illisible : ERR_IMAGE_READ ; manque de mémoire : ERR_MEMORY.
   */
  fun charger(ctx: Context, uri: String, maxCote: Int = 0): Bitmap =
    Erreurs.avecCode(Erreurs.LECTURE_IMAGE) { chargerBrut(ctx, uri, maxCote) }

  private fun chargerBrut(ctx: Context, uri: String, maxCote: Int): Bitmap {
    val bornes = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    ouvrir(ctx, uri).use { BitmapFactory.decodeStream(it, null, bornes) }
    var echantillon = 1
    if (maxCote > 0) while (max(bornes.outWidth, bornes.outHeight) / (echantillon * 2) >= maxCote) echantillon *= 2
    val opts = BitmapFactory.Options().apply { inSampleSize = echantillon }
    var bmp = ouvrir(ctx, uri).use { BitmapFactory.decodeStream(it, null, opts) }
      ?: throw ErreurScanner(Erreurs.LECTURE_IMAGE, "cannot decode image")
    val orientation = try {
      ouvrir(ctx, uri).use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL) }
    } catch (_: Throwable) { ExifInterface.ORIENTATION_NORMAL }
    val deg = when (orientation) {
      ExifInterface.ORIENTATION_ROTATE_90 -> 90
      ExifInterface.ORIENTATION_ROTATE_180 -> 180
      ExifInterface.ORIENTATION_ROTATE_270 -> 270
      else -> 0
    }
    if (deg != 0) {
      val r = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, Matrix().apply { postRotate(deg.toFloat()) }, true)
      bmp.recycle(); bmp = r
    }
    if (maxCote > 0 && max(bmp.width, bmp.height) > maxCote) {
      val s = maxCote.toFloat() / max(bmp.width, bmp.height)
      val r = Bitmap.createScaledBitmap(bmp, (bmp.width * s).toInt(), (bmp.height * s).toInt(), true)
      bmp.recycle(); bmp = r
    }
    return bmp
  }

  /** Écriture impossible (stockage plein…) : ERR_SAVE. */
  fun ecrireJpeg(bmp: Bitmap, dest: String, qualite: Int) {
    val ok = try {
      File(dest).parentFile?.mkdirs()
      FileOutputStream(dest).use { bmp.compress(Bitmap.CompressFormat.JPEG, qualite, it) }
    } catch (e: IOException) {
      throw ErreurScanner(Erreurs.ENREGISTREMENT, Erreurs.detail(e), e)
    }
    if (!ok) throw ErreurScanner(Erreurs.ENREGISTREMENT, "JPEG encoding failed")
  }

  /** Copie une image (galerie, appareil) dans le dossier de l'app, à l'endroit. */
  fun importer(ctx: Context, uri: String, dest: String, maxCote: Int): IntArray {
    val bmp = charger(ctx, uri, maxCote)
    try {
      ecrireJpeg(bmp, dest, 92)
      return intArrayOf(bmp.width, bmp.height)
    } finally {
      bmp.recycle()
    }
  }

  /** Tourne le fichier source de 90° (sens horaire si deg > 0). */
  fun tournerFichier(ctx: Context, src: String, deg: Int, dest: String) {
    val bmp = charger(ctx, src)
    val r = try {
      Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, Matrix().apply { postRotate(deg.toFloat()) }, true)
    } finally {
      bmp.recycle()
    }
    try { ecrireJpeg(r, dest, 92) } finally { r.recycle() }
  }

  /**
   * Redresse + filtre une page.
   * filtre : original | auto | parfait | lumiere ; luminosite -100..100 ; contraste -100..100.
   */
  fun rendre(
    ctx: Context, src: String, coins: FloatArray?, filtre: String,
    luminosite: Double, contraste: Double, maxCote: Int, dest: String, qualite: Int,
  ): IntArray {
    Detecteur.init()
    // tout est libéré dans le finally, même en cas d'erreur (release / recycle en double sont sans effet)
    var bmp: Bitmap? = null
    var out: Bitmap? = null
    val rgba = Mat()
    val tmp = Mat()
    var img = Mat()
    var filtree: Mat? = null
    try {
      bmp = charger(ctx, src, if (maxCote > 0) (maxCote * 1.4).toInt() else 0)
      Utils.bitmapToMat(bmp, rgba)
      bmp.recycle(); bmp = null
      Imgproc.cvtColor(rgba, img, Imgproc.COLOR_RGBA2RGB)
      rgba.release()
      if (coins != null) { val w = Detecteur.redresser(img, coins); img.release(); img = w }
      if (maxCote > 0 && max(img.cols(), img.rows()) > maxCote) {
        val s = maxCote.toDouble() / max(img.cols(), img.rows())
        val r = Mat()
        Imgproc.resize(img, r, Size(img.cols() * s, img.rows() * s), 0.0, 0.0, Imgproc.INTER_AREA)
        img.release(); img = r
      }
      val f = filtrer(img, filtre)
      filtree = f
      if (f !== img) img.release()
      reglages(f, luminosite, contraste)
      val o = Bitmap.createBitmap(f.cols(), f.rows(), Bitmap.Config.ARGB_8888)
      out = o
      Imgproc.cvtColor(f, tmp, if (f.channels() == 1) Imgproc.COLOR_GRAY2RGBA else Imgproc.COLOR_RGB2RGBA)
      Utils.matToBitmap(tmp, o)
      tmp.release(); f.release()
      ecrireJpeg(o, dest, qualite)
      return intArrayOf(o.width, o.height)
    } finally {
      bmp?.recycle(); out?.recycle()
      rgba.release(); tmp.release(); img.release(); filtree?.release()
    }
  }

  /** Fond de page estimé : fermeture morphologique sur une image réduite, puis flou. */
  private fun fond(canal: Mat): Mat {
    val s = 0.25
    val petit = Mat()
    Imgproc.resize(canal, petit, Size(max(1.0, canal.cols() * s), max(1.0, canal.rows() * s)), 0.0, 0.0, Imgproc.INTER_AREA)
    val k = max(7, (max(petit.cols(), petit.rows()) / 25) or 1)
    val noyau = Imgproc.getStructuringElement(Imgproc.MORPH_ELLIPSE, Size(k.toDouble(), k.toDouble()))
    Imgproc.morphologyEx(petit, petit, Imgproc.MORPH_CLOSE, noyau)
    Imgproc.medianBlur(petit, petit, 5)
    val grand = Mat()
    Imgproc.resize(petit, grand, canal.size(), 0.0, 0.0, Imgproc.INTER_LINEAR)
    petit.release(); noyau.release()
    return grand
  }

  /** Divise par le fond : ombres et papier gris deviennent blancs. */
  private fun normaliser(canal: Mat): Mat {
    val f = fond(canal)
    val out = Mat()
    Core.divide(canal, f, out, 255.0)
    f.release()
    return out
  }

  private fun courbe(img: Mat, lut: (Double) -> Double) {
    val table = Mat(1, 256, CvType.CV_8U)
    val b = ByteArray(256) { lut(it.toDouble()).coerceIn(0.0, 255.0).toInt().toByte() }
    table.put(0, 0, b)
    Core.LUT(img, table, img)
    table.release()
  }

  private fun filtrer(rgb: Mat, filtre: String): Mat {
    when (filtre) {
      "auto", "lumiere" -> {
        val canaux = ArrayList<Mat>()
        Core.split(rgb, canaux)
        val norm = canaux.map { normaliser(it) }
        canaux.forEach { it.release() }
        val out = Mat()
        Core.merge(norm, out)
        norm.forEach { it.release() }
        if (filtre == "auto") courbe(out) { 255.0 * (it / 255.0).pow(1.35) } // encre plus dense
        else courbe(out) { 255.0 * (it / 255.0).pow(0.85) } // plus clair
        return out
      }
      "parfait" -> return noirEtBlanc(rgb)
      else -> return rgb
    }
  }

  /**
   * Fond fin pour le noir et blanc : noyau calé sur l'épaisseur du texte plutôt que sur la page,
   * pour suivre aussi les bords nets d'une ombre de main (sinon il en reste un trait gris).
   */
  private fun fondFin(canal: Mat): Mat {
    val s = 0.25
    val petit = Mat()
    Imgproc.resize(canal, petit, Size(max(1.0, canal.cols() * s), max(1.0, canal.rows() * s)), 0.0, 0.0, Imgproc.INTER_AREA)
    val k = max(5, (max(canal.cols(), canal.rows()) * 0.005).toInt() or 1)
    val noyau = Imgproc.getStructuringElement(Imgproc.MORPH_ELLIPSE, Size(k.toDouble(), k.toDouble()))
    Imgproc.morphologyEx(petit, petit, Imgproc.MORPH_CLOSE, noyau)
    Imgproc.GaussianBlur(petit, petit, Size(0.0, 0.0), k / 4.0)
    val grand = Mat()
    Imgproc.resize(petit, grand, canal.size(), 0.0, 0.0, Imgproc.INTER_CUBIC)
    petit.release(); noyau.release()
    return grand
  }

  /** Valeur sous laquelle se trouve la fraction p des pixels (image 8 bits, un canal). */
  private fun centile(img: Mat, p: Double): Double {
    val hist = Mat()
    val canaux = MatOfInt(0); val masque = Mat(); val tailles = MatOfInt(256); val bornes = MatOfFloat(0f, 256f)
    try {
      Imgproc.calcHist(listOf(img), canaux, masque, hist, tailles, bornes)
      val total = img.total().toDouble()
      var cumul = 0.0
      for (v in 0 until 256) {
        cumul += hist.get(v, 0)[0]
        if (cumul / total >= p) return v.toDouble()
      }
      return 255.0
    } finally {
      hist.release(); canaux.release(); masque.release(); tailles.release(); bornes.release()
    }
  }

  /**
   * Noir et blanc pour l'impression : papier en blanc pur (pas d'encre gaspillée, pas de grain),
   * texte noir dense aux bords lissés. Ombres et papier jauni sont retirés en divisant par le fond,
   * puis les niveaux sont recalés sur le papier et l'encre de la page elle-même.
   *
   * Réglé pour une page de 2400 px de grand côté (le rendu final) : le flou et l'accentuation
   * suivent la taille de l'image, pour que l'aperçu réduit ressemble au rendu final.
   */
  private fun noirEtBlanc(rgb: Mat): Mat {
    val gris = Mat()
    Imgproc.cvtColor(rgb, gris, Imgproc.COLOR_RGB2GRAY)
    val echelle = max(gris.cols(), gris.rows()) / 2400.0
    val aReference = abs(echelle - 1.0) < 1e-3
    // bruit du capteur : 3×3 (sigma 0,8) à 2400 px, à l'échelle ailleurs
    if (aReference) Imgproc.GaussianBlur(gris, gris, Size(3.0, 3.0), 0.0)
    else Imgproc.GaussianBlur(gris, gris, Size(0.0, 0.0), 0.8 * echelle)
    val f = fondFin(gris)
    val norm = Mat()
    Core.divide(gris, f, norm, 255.0)
    gris.release(); f.release()
    // la moitié des pixels au moins est du papier ; 1 % des plus sombres donne l'encre
    val papier = centile(norm, 0.5)
    val encre = min(centile(norm, 0.01), papier - 60.0)
    val blanc = encre + (papier - encre) * 0.86
    val noir = encre + (papier - encre) * 0.08
    courbe(norm) { v ->
      val x = ((v - noir) / max(1.0, blanc - noir)).coerceIn(0.0, 1.0)
      val y = x.pow(1.7) // traits plus denses
      if (y > 0.93) 255.0 else 255.0 * y
    }
    // bords nets, puis on remet en blanc pur ce que l'accentuation a grisé
    val flou = Mat()
    Imgproc.GaussianBlur(norm, flou, Size(0.0, 0.0), if (aReference) 1.0 else 1.0 * echelle)
    Core.addWeighted(norm, 1.5, flou, -0.5, 0.0, norm)
    flou.release()
    courbe(norm) { v -> if (v > 238.0) 255.0 else v }
    return norm
  }

  private fun reglages(img: Mat, luminosite: Double, contraste: Double) {
    if (luminosite == 0.0 && contraste == 0.0) return
    val a = 1.0 + contraste / 100.0 * 0.8
    val b = 128.0 * (1 - a) + luminosite * 1.2
    img.convertTo(img, -1, a, b)
  }

  // ---------- PDF ----------

  /** Image prête à embarquer : JPEG (DCTDecode) et son espace de couleurs. */
  private class ImagePdf(val jpeg: ByteArray, val largeur: Int, val hauteur: Int, val gris: Boolean)

  /** Dimensions et nombre de composantes d'un JPEG (marqueur SOF), ou null s'il ne convient pas tel quel. */
  private fun enteteJpeg(f: File): Triple<Int, Int, Int>? {
    try {
      DataInputStream(f.inputStream().buffered()).use { d ->
        if (d.readUnsignedByte() != 0xFF || d.readUnsignedByte() != 0xD8) return null
        while (true) {
          if (d.readUnsignedByte() != 0xFF) return null
          var m = d.readUnsignedByte()
          while (m == 0xFF) m = d.readUnsignedByte()
          if (m == 0x01 || m in 0xD0..0xD7) continue // marqueurs sans longueur
          if (m == 0xD9 || m == 0xDA) return null      // fin ou données avant tout SOF
          val longueur = d.readUnsignedShort()
          // SOF0 (base), SOF1 (étendu), SOF2 (progressif) : lus par tous les lecteurs PDF 1.3+
          if (m == 0xC0 || m == 0xC1 || m == 0xC2) {
            val precision = d.readUnsignedByte()
            val h = d.readUnsignedShort(); val w = d.readUnsignedShort()
            val composantes = d.readUnsignedByte()
            return if (precision == 8 && w > 0 && h > 0 && (composantes == 1 || composantes == 3)) Triple(w, h, composantes) else null
          }
          if (m in 0xC3..0xCF && m != 0xC4 && m != 0xC8 && m != 0xCC) return null // sans perte, arithmétique…
          if (longueur < 2) return null
          d.readFully(ByteArray(longueur - 2))
        }
      }
    } catch (_: Exception) {
      return null
    }
  }

  /** JPEG déjà à l'endroit (sans rotation EXIF) : ses octets peuvent aller tels quels dans le PDF. */
  private fun sansRotationExif(f: File): Boolean = try {
    val o = ExifInterface(f).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
    o == ExifInterface.ORIENTATION_NORMAL || o == ExifInterface.ORIENTATION_UNDEFINED
  } catch (_: Exception) { false }

  /** Vrai si l'image est en niveaux de gris (R = G = B, à l'arrondi JPEG près) sur un échantillon de pixels. */
  private fun enNiveauxDeGris(bmp: Bitmap): Boolean {
    val n = 64
    val ligne = IntArray(bmp.width)
    for (j in 0 until n) {
      val y = ((j + 0.5) * bmp.height / n).toInt().coerceIn(0, bmp.height - 1)
      bmp.getPixels(ligne, 0, bmp.width, 0, y, bmp.width, 1)
      for (i in 0 until n) {
        val c = ligne[((i + 0.5) * bmp.width / n).toInt().coerceIn(0, bmp.width - 1)]
        val r = (c shr 16) and 0xFF; val g = (c shr 8) and 0xFF; val b = c and 0xFF
        if (abs(r - g) > 3 || abs(g - b) > 3 || abs(r - b) > 3) return false
      }
    }
    return true
  }

  /** JPEG à une seule composante (OpenCV) : un tiers de données en moins à décoder, fichier plus léger. */
  private fun jpegGris(bmp: Bitmap, qualite: Int): ByteArray {
    Detecteur.init()
    val rgba = Mat(); val gris = Mat(); val octets = MatOfByte(); val params = MatOfInt(Imgcodecs.IMWRITE_JPEG_QUALITY, qualite)
    try {
      Utils.bitmapToMat(bmp, rgba)
      Imgproc.cvtColor(rgba, gris, Imgproc.COLOR_RGBA2GRAY)
      if (!Imgcodecs.imencode(".jpg", gris, octets, params)) throw IOException("grayscale JPEG encoding failed")
      return octets.toArray()
    } finally {
      rgba.release(); gris.release(); octets.release(); params.release()
    }
  }

  /**
   * Image d'une page pour le PDF : le JPEG source tel quel s'il n'a pas à être réduit
   * (aucune perte, aucun décodage), sinon réduit puis réencodé, en gris quand il l'est.
   */
  private fun imagePdf(ctx: Context, src: String, maxCote: Int, qualite: Int): ImagePdf {
    val f = File(chemin(src))
    if (f.isFile) {
      val e = enteteJpeg(f)
      if (e != null && (maxCote <= 0 || max(e.first, e.second) <= maxCote) && sansRotationExif(f)) {
        return ImagePdf(Erreurs.avecCode(Erreurs.LECTURE_IMAGE) { f.readBytes() }, e.first, e.second, e.third == 1)
      }
    }
    val bmp = charger(ctx, src, maxCote)
    try {
      val gris = enNiveauxDeGris(bmp)
      val jpeg = if (gris) jpegGris(bmp, qualite)
        else ByteArrayOutputStream().use { bmp.compress(Bitmap.CompressFormat.JPEG, qualite, it); it.toByteArray() }
      return ImagePdf(jpeg, bmp.width, bmp.height, gris)
    } finally {
      bmp.recycle()
    }
  }

  /**
   * PDF A4, une image par page, centrée sur fond blanc. A4 portrait ou paysage
   * selon la forme de la page. Les JPEG sont embarqués tels quels (DCTDecode) :
   * fichier léger, aucune recompression par Android. Chaque objet est écrit au fil de
   * l'eau : une seule page à la fois en mémoire, quel que soit le nombre de pages.
   */
  fun pdf(ctx: Context, pages: List<String>, dest: String, maxCote: Int, qualite: Int) {
    // 1 = catalogue, 2 = arbre des pages ; ensuite image, contenu, page pour chaque page
    val prochain = 3 + 3 * pages.size
    val positions = LongArray(prochain)
    val idsPages = ArrayList<Int>()
    val fichier = File(dest)
    fichier.parentFile?.mkdirs()
    var fini = false
    try {
      val sortie = try { BufferedOutputStream(FileOutputStream(fichier), 1 shl 16) } catch (e: IOException) {
        throw ErreurScanner(Erreurs.ENREGISTREMENT, Erreurs.detail(e), e)
      }
      sortie.use { out ->
        var pos = 0L
        fun ecrire(b: ByteArray) {
          try { out.write(b) } catch (e: IOException) { throw ErreurScanner(Erreurs.ENREGISTREMENT, Erreurs.detail(e), e) }
          pos += b.size
        }
        fun objet(id: Int, vararg morceaux: ByteArray) {
          positions[id] = pos
          ecrire("$id 0 obj\n".toByteArray())
          for (m in morceaux) ecrire(m)
          ecrire("\nendobj\n".toByteArray())
        }
        ecrire("%PDF-1.4\n%âãÏÓ\n".toByteArray(Charsets.ISO_8859_1))
        var id = 3
        for (src in pages) {
          val image = imagePdf(ctx, src, maxCote, qualite)
          val iw = image.largeur.toDouble(); val ih = image.hauteur.toDouble()
          val paysage = iw > ih
          val pw = if (paysage) 842.0 else 595.0
          val ph = if (paysage) 595.0 else 842.0
          val marge = 0.0
          val s = minOf((pw - 2 * marge) / iw, (ph - 2 * marge) / ih)
          val dw = iw * s; val dh = ih * s
          val x = (pw - dw) / 2; val y = (ph - dh) / 2
          val idImg = id++; val idContenu = id++; val idPage = id++
          val couleurs = if (image.gris) "/DeviceGray" else "/DeviceRGB"
          val entete = "<< /Type /XObject /Subtype /Image /Width ${image.largeur} /Height ${image.hauteur} /ColorSpace $couleurs /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.jpeg.size} >>\nstream\n"
          objet(idImg, entete.toByteArray(), image.jpeg, "\nendstream".toByteArray())
          val flux = "q ${f(dw)} 0 0 ${f(dh)} ${f(x)} ${f(y)} cm /Im0 Do Q"
          objet(idContenu, "<< /Length ${flux.length} >>\nstream\n$flux\nendstream".toByteArray())
          objet(idPage, ("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(pw)} ${f(ph)}] " +
            "/Resources << /XObject << /Im0 $idImg 0 R >> >> /Contents $idContenu 0 R >>").toByteArray())
          idsPages += idPage
        }
        objet(1, "<< /Type /Catalog /Pages 2 0 R >>".toByteArray())
        objet(2, "<< /Type /Pages /Kids [${idsPages.joinToString(" ") { "$it 0 R" }}] /Count ${idsPages.size} >>".toByteArray())
        val xref = pos
        val sb = StringBuilder("xref\n0 $prochain\n0000000000 65535 f \n")
        for (i in 1 until prochain) sb.append(String.format(java.util.Locale.US, "%010d 00000 n \n", positions[i]))
        sb.append("trailer\n<< /Size $prochain /Root 1 0 R >>\nstartxref\n$xref\n%%EOF\n")
        ecrire(sb.toString().toByteArray())
      }
      fini = true
    } finally {
      if (!fini) fichier.delete() // pas de PDF tronqué
    }
  }

  private fun f(v: Double) = String.format(java.util.Locale.US, "%.2f", v)
}
