package expo.modules.scanner

import android.graphics.Bitmap
import org.opencv.android.OpenCVLoader
import org.opencv.android.Utils
import org.opencv.core.Core
import org.opencv.core.CvType
import org.opencv.core.Mat
import org.opencv.core.MatOfDouble
import org.opencv.core.MatOfPoint
import org.opencv.core.MatOfPoint2f
import org.opencv.core.Point
import org.opencv.core.Size
import org.opencv.imgproc.Imgproc
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Trouve le contour d'une feuille dans une image en niveaux de gris.
 * Les coins sont rendus normalisés (0..1) dans l'ordre haut-gauche, haut-droit,
 * bas-droit, bas-gauche : [x0, y0, x1, y1, x2, y2, x3, y3].
 */
object Detecteur {
  private var pret = false

  fun init(): Boolean {
    if (!pret) pret = OpenCVLoader.initLocal()
    return pret
  }

  /** gris : image 8 bits déjà à l'endroit. Ne la libère pas. */
  fun detecter(gris: Mat): FloatArray? {
    if (!init()) return null
    val w = gris.cols().toDouble()
    val h = gris.rows().toDouble()
    val echelle = 480.0 / max(w, h)
    val petit = Mat()
    if (echelle < 1) Imgproc.resize(gris, petit, Size(w * echelle, h * echelle), 0.0, 0.0, Imgproc.INTER_AREA)
    else gris.copyTo(petit)
    val flou = Mat()
    Imgproc.GaussianBlur(petit, flou, Size(5.0, 5.0), 0.0)

    val aireMin = petit.rows() * petit.cols() * 0.12
    // 1) bords de Canny, seuils calés sur la luminosité médiane
    var quad = parBords(flou, aireMin)
    // 2) repli : feuille claire sur fond sombre, seuil d'Otsu
    if (quad == null) quad = parSeuil(flou, aireMin)

    val pw = petit.cols().toFloat()
    val ph = petit.rows().toFloat()
    petit.release(); flou.release()
    quad ?: return null
    val pts = ordonner(quad)
    return floatArrayOf(
      pts[0].x.toFloat() / pw, pts[0].y.toFloat() / ph,
      pts[1].x.toFloat() / pw, pts[1].y.toFloat() / ph,
      pts[2].x.toFloat() / pw, pts[2].y.toFloat() / ph,
      pts[3].x.toFloat() / pw, pts[3].y.toFloat() / ph,
    )
  }

  fun detecter(bitmap: Bitmap): FloatArray? {
    if (!init()) return null
    val couleur = Mat()
    Utils.bitmapToMat(bitmap, couleur)
    val gris = Mat()
    Imgproc.cvtColor(couleur, gris, Imgproc.COLOR_RGBA2GRAY)
    couleur.release()
    val r = detecter(gris)
    gris.release()
    return r
  }

  private fun mediane(m: Mat): Double {
    val hist = IntArray(256)
    val buf = ByteArray(m.total().toInt())
    m.get(0, 0, buf)
    for (b in buf) hist[b.toInt() and 0xff]++
    var cumul = 0
    val moitie = buf.size / 2
    for (i in 0..255) { cumul += hist[i]; if (cumul >= moitie) return i.toDouble() }
    return 128.0
  }

  private fun parBords(flou: Mat, aireMin: Double): Array<Point>? {
    val med = mediane(flou)
    val bords = Mat()
    Imgproc.Canny(flou, bords, max(10.0, 0.5 * med), max(40.0, 1.2 * med))
    val noyau = Imgproc.getStructuringElement(Imgproc.MORPH_RECT, Size(3.0, 3.0))
    Imgproc.dilate(bords, bords, noyau)
    val r = meilleurQuad(bords, aireMin)
    bords.release(); noyau.release()
    return r
  }

  private fun parSeuil(flou: Mat, aireMin: Double): Array<Point>? {
    // image presque uniforme (objectif masqué, mur, nuit) : Otsu y inventerait une feuille
    val moy = MatOfDouble(); val ecart = MatOfDouble()
    Core.meanStdDev(flou, moy, ecart)
    val contraste = ecart.toArray()[0]
    moy.release(); ecart.release()
    if (contraste < 18) return null
    val bin = Mat()
    Imgproc.threshold(flou, bin, 0.0, 255.0, Imgproc.THRESH_BINARY + Imgproc.THRESH_OTSU)
    val noyau = Imgproc.getStructuringElement(Imgproc.MORPH_RECT, Size(7.0, 7.0))
    Imgproc.morphologyEx(bin, bin, Imgproc.MORPH_CLOSE, noyau)
    val r = meilleurQuad(bin, aireMin)
    bin.release(); noyau.release()
    return r
  }

  private fun meilleurQuad(binaire: Mat, aireMin: Double): Array<Point>? {
    val contours = ArrayList<MatOfPoint>()
    val hier = Mat()
    Imgproc.findContours(binaire, contours, hier, Imgproc.RETR_LIST, Imgproc.CHAIN_APPROX_SIMPLE)
    hier.release()
    // un contour qui couvre presque toute l'image, c'est le bord de l'image, pas une feuille
    val aireMax = binaire.rows() * binaire.cols() * 0.92
    val tries = contours
      .map { it to Imgproc.contourArea(it) }
      .filter { it.second >= aireMin && it.second <= aireMax }
      .sortedByDescending { it.second }
      .take(6)
    var trouve: Array<Point>? = null
    for ((c, _) in tries) {
      val c2f = MatOfPoint2f(*c.toArray())
      val perim = Imgproc.arcLength(c2f, true)
      // tolérance croissante : coins arrondis, ombre, doigt sur le bord…
      for (eps in doubleArrayOf(0.02, 0.03, 0.045)) {
        val approx = MatOfPoint2f()
        Imgproc.approxPolyDP(c2f, approx, eps * perim, true)
        val pts = approx.toArray()
        approx.release()
        if (pts.size == 4 && Imgproc.isContourConvex(MatOfPoint(*pts)) &&
          Imgproc.contourArea(MatOfPoint(*pts)) >= aireMin) {
          trouve = pts; break
        }
      }
      c2f.release()
      if (trouve != null) break
    }
    contours.forEach { it.release() }
    return trouve
  }

  private fun ordonner(p: Array<Point>): Array<Point> {
    val hg = p.minByOrNull { it.x + it.y }!!
    val bd = p.maxByOrNull { it.x + it.y }!!
    val hd = p.minByOrNull { it.y - it.x }!!
    val bg = p.maxByOrNull { it.y - it.x }!!
    return arrayOf(hg, hd, bd, bg)
  }

  /** Redresse la zone délimitée par les coins normalisés. */
  fun redresser(src: Bitmap, coins: FloatArray): Bitmap {
    init()
    val w = src.width.toDouble()
    val h = src.height.toDouble()
    val p = Array(4) { Point(coins[it * 2] * w, coins[it * 2 + 1] * h) }
    val largeur = max(hypot(p[1].x - p[0].x, p[1].y - p[0].y), hypot(p[2].x - p[3].x, p[2].y - p[3].y))
    val hauteur = max(hypot(p[3].x - p[0].x, p[3].y - p[0].y), hypot(p[2].x - p[1].x, p[2].y - p[1].y))
    val ow = max(1, largeur.roundToInt())
    val oh = max(1, hauteur.roundToInt())
    val de = MatOfPoint2f(*p)
    val vers = MatOfPoint2f(Point(0.0, 0.0), Point(ow - 1.0, 0.0), Point(ow - 1.0, oh - 1.0), Point(0.0, oh - 1.0))
    val m = Imgproc.getPerspectiveTransform(de, vers)
    val entree = Mat()
    Utils.bitmapToMat(src, entree)
    val sortie = Mat(oh, ow, CvType.CV_8UC4)
    Imgproc.warpPerspective(entree, sortie, m, Size(ow.toDouble(), oh.toDouble()), Imgproc.INTER_CUBIC)
    val bmp = Bitmap.createBitmap(ow, oh, Bitmap.Config.ARGB_8888)
    Utils.matToBitmap(sortie, bmp)
    de.release(); vers.release(); m.release(); entree.release(); sortie.release()
    return bmp
  }

  /** Tourne une image de 90/180/270 degrés (sens horaire). */
  fun tourner(gris: Mat, degres: Int): Mat {
    if (degres % 360 == 0) return gris
    val out = Mat()
    val code = when ((degres % 360 + 360) % 360) {
      90 -> Core.ROTATE_90_CLOCKWISE
      180 -> Core.ROTATE_180
      else -> Core.ROTATE_90_COUNTERCLOCKWISE
    }
    Core.rotate(gris, out, code)
    return out
  }
}
