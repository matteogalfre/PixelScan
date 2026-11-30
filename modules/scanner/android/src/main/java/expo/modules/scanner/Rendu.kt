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
import org.opencv.core.Size
import org.opencv.imgproc.Imgproc
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import kotlin.math.max
import kotlin.math.pow

/** Lecture des images, filtres de document et écriture JPEG / PDF. */
object Rendu {

  fun chemin(uri: String): String = Uri.parse(uri).path ?: uri

  private fun ouvrir(ctx: Context, uri: String): InputStream {
    val u = Uri.parse(uri)
    return if (u.scheme == "content") ctx.contentResolver.openInputStream(u)!!
    else File(u.path ?: uri).inputStream()
  }

  /** Charge une image à l'endroit (EXIF appliqué), réduite à maxCote si demandé. */
  fun charger(ctx: Context, uri: String, maxCote: Int = 0): Bitmap {
    val bornes = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    ouvrir(ctx, uri).use { BitmapFactory.decodeStream(it, null, bornes) }
    var echantillon = 1
    if (maxCote > 0) while (max(bornes.outWidth, bornes.outHeight) / (echantillon * 2) >= maxCote) echantillon *= 2
    val opts = BitmapFactory.Options().apply { inSampleSize = echantillon }
    var bmp = ouvrir(ctx, uri).use { BitmapFactory.decodeStream(it, null, opts) }
      ?: throw IllegalArgumentException("image illisible")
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

  fun ecrireJpeg(bmp: Bitmap, dest: String, qualite: Int) {
    File(dest).parentFile?.mkdirs()
    FileOutputStream(dest).use { bmp.compress(Bitmap.CompressFormat.JPEG, qualite, it) }
  }

  /** Copie une image (galerie, appareil) dans le dossier de l'app, à l'endroit. */
  fun importer(ctx: Context, uri: String, dest: String, maxCote: Int): IntArray {
    val bmp = charger(ctx, uri, maxCote)
    ecrireJpeg(bmp, dest, 92)
    val r = intArrayOf(bmp.width, bmp.height)
    bmp.recycle()
    return r
  }

  /** Tourne le fichier source de 90° (sens horaire si deg > 0). */
  fun tournerFichier(ctx: Context, src: String, deg: Int, dest: String) {
    val bmp = charger(ctx, src)
    val r = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, Matrix().apply { postRotate(deg.toFloat()) }, true)
    bmp.recycle()
    ecrireJpeg(r, dest, 92)
    r.recycle()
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
    val bmp = charger(ctx, src, if (maxCote > 0) (maxCote * 1.4).toInt() else 0)
    val rgba = Mat()
    Utils.bitmapToMat(bmp, rgba)
    bmp.recycle()
    var img = Mat()
    Imgproc.cvtColor(rgba, img, Imgproc.COLOR_RGBA2RGB)
    rgba.release()
    if (coins != null) { val w = Detecteur.redresser(img, coins); img.release(); img = w }
    if (maxCote > 0 && max(img.cols(), img.rows()) > maxCote) {
      val s = maxCote.toDouble() / max(img.cols(), img.rows())
      val r = Mat()
      Imgproc.resize(img, r, Size(img.cols() * s, img.rows() * s), 0.0, 0.0, Imgproc.INTER_AREA)
      img.release(); img = r
    }
    val filtree = filtrer(img, filtre)
    if (filtree !== img) img.release()
    reglages(filtree, luminosite, contraste)
    val out = Bitmap.createBitmap(filtree.cols(), filtree.rows(), Bitmap.Config.ARGB_8888)
    val tmp = Mat()
    Imgproc.cvtColor(filtree, tmp, if (filtree.channels() == 1) Imgproc.COLOR_GRAY2RGBA else Imgproc.COLOR_RGB2RGBA)
    Utils.matToBitmap(tmp, out)
    tmp.release(); filtree.release()
    ecrireJpeg(out, dest, qualite)
    val r = intArrayOf(out.width, out.height)
    out.recycle()
    return r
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
      "parfait" -> {
        val gris = Mat()
        Imgproc.cvtColor(rgb, gris, Imgproc.COLOR_RGB2GRAY)
        val norm = normaliser(gris)
        gris.release()
        // courbe en S serrée : fond blanc pur, texte noir net, sans le crénelage d'un seuil
        courbe(norm) { v ->
          val x = (v - 200.0) / 22.0
          255.0 / (1.0 + Math.exp(-x))
        }
        return norm
      }
      else -> return rgb
    }
  }

  private fun reglages(img: Mat, luminosite: Double, contraste: Double) {
    if (luminosite == 0.0 && contraste == 0.0) return
    val a = 1.0 + contraste / 100.0 * 0.8
    val b = 128.0 * (1 - a) + luminosite * 1.2
    img.convertTo(img, -1, a, b)
  }

  // ---------- PDF ----------

  /**
   * PDF A4, une image par page, centrée sur fond blanc. A4 portrait ou paysage
   * selon la forme de la page. Les JPEG sont embarqués tels quels (DCTDecode) :
   * fichier léger, aucune recompression par Android.
   */
  fun pdf(ctx: Context, pages: List<String>, dest: String, maxCote: Int, qualite: Int) {
    val idsPages = ArrayList<Int>()
    // 1 = catalogue, 2 = arbre des pages ; ensuite image, contenu, page pour chaque page
    val corps = ArrayList<Pair<Int, ByteArray>>()
    var prochain = 3
    for (src in pages) {
      val bmp = charger(ctx, src, maxCote)
      val jpeg = ByteArrayOutputStream().use { bmp.compress(Bitmap.CompressFormat.JPEG, qualite, it); it.toByteArray() }
      val iw = bmp.width.toDouble(); val ih = bmp.height.toDouble()
      bmp.recycle()
      val paysage = iw > ih
      val pw = if (paysage) 842.0 else 595.0
      val ph = if (paysage) 595.0 else 842.0
      val marge = 0.0
      val s = minOf((pw - 2 * marge) / iw, (ph - 2 * marge) / ih)
      val dw = iw * s; val dh = ih * s
      val x = (pw - dw) / 2; val y = (ph - dh) / 2
      val idImg = prochain++; val idContenu = prochain++; val idPage = prochain++
      val entete = "<< /Type /XObject /Subtype /Image /Width ${iw.toInt()} /Height ${ih.toInt()} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>\nstream\n"
      corps += idImg to (entete.toByteArray() + jpeg + "\nendstream".toByteArray())
      val flux = "q ${f(dw)} 0 0 ${f(dh)} ${f(x)} ${f(y)} cm /Im0 Do Q"
      corps += idContenu to "<< /Length ${flux.length} >>\nstream\n$flux\nendstream".toByteArray()
      corps += idPage to ("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(pw)} ${f(ph)}] " +
        "/Resources << /XObject << /Im0 $idImg 0 R >> >> /Contents $idContenu 0 R >>").toByteArray()
      idsPages += idPage
    }
    corps += 1 to "<< /Type /Catalog /Pages 2 0 R >>".toByteArray()
    corps += 2 to "<< /Type /Pages /Kids [${idsPages.joinToString(" ") { "$it 0 R" }}] /Count ${idsPages.size} >>".toByteArray()
    corps.sortBy { it.first }

    File(dest).parentFile?.mkdirs()
    FileOutputStream(dest).use { out ->
      var pos = 0L
      fun ecrire(b: ByteArray) { out.write(b); pos += b.size }
      ecrire("%PDF-1.4\n%âãÏÓ\n".toByteArray(Charsets.ISO_8859_1))
      val positions = LongArray(prochain)
      for ((id, contenu) in corps) {
        positions[id] = pos
        ecrire("$id 0 obj\n".toByteArray()); ecrire(contenu); ecrire("\nendobj\n".toByteArray())
      }
      val xref = pos
      val sb = StringBuilder("xref\n0 $prochain\n0000000000 65535 f \n")
      for (i in 1 until prochain) sb.append(String.format("%010d 00000 n \n", positions[i]))
      sb.append("trailer\n<< /Size $prochain /Root 1 0 R >>\nstartxref\n$xref\n%%EOF\n")
      ecrire(sb.toString().toByteArray())
    }
  }

  private fun f(v: Double) = String.format(java.util.Locale.US, "%.2f", v)
}
