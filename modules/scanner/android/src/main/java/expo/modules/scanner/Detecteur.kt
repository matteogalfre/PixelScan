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
import org.opencv.core.Scalar
import org.opencv.core.Size
import org.opencv.imgproc.Imgproc
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Trouve le contour d'une feuille dans une image en niveaux de gris.
 * Les coins sont rendus normalisés (0..1) dans l'ordre haut-gauche, haut-droit,
 * bas-droit, bas-gauche : [x0, y0, x1, y1, x2, y2, x3, y3].
 *
 * Précision : approxPolyDP donne des coins approximatifs (coins arrondis, ombre,
 * doigt). On refait donc chaque côté par une droite ajustée sur les points du contour
 * (en ignorant les abords des coins), et les coins deviennent l'intersection des
 * droites voisines.
 */
object Detecteur {
  @Volatile private var pret = false

  /** Charge OpenCV au premier besoin (viseur, rendu, détection), pas au démarrage de l'app. */
  @Synchronized fun init(): Boolean {
    if (!pret) pret = OpenCVLoader.initLocal()
    return pret
  }

  /** gris : image 8 bits déjà à l'endroit, au plus ~cote px de grand côté. Ne la libère pas. */
  fun detecter(gris: Mat, cote: Double = 560.0): FloatArray? {
    if (!init()) return null
    val w = gris.cols().toDouble()
    val h = gris.rows().toDouble()
    val echelle = cote / max(w, h)
    val petit = Mat()
    if (echelle < 1) Imgproc.resize(gris, petit, Size(w * echelle, h * echelle), 0.0, 0.0, Imgproc.INTER_AREA)
    else gris.copyTo(petit)
    val flou = Mat()
    Imgproc.GaussianBlur(petit, flou, Size(5.0, 5.0), 0.0)

    val aireMin = petit.rows() * petit.cols() * 0.10
    var quad = parBords(flou, aireMin)
    if (quad == null) quad = parSeuil(flou, aireMin)

    val pw = petit.cols().toFloat()
    val ph = petit.rows().toFloat()
    petit.release(); flou.release()
    quad ?: return null
    val pts = ordonner(quad)
    return FloatArray(8) { if (it % 2 == 0) pts[it / 2].x.toFloat() / pw else pts[it / 2].y.toFloat() / ph }
  }

  fun detecter(bitmap: Bitmap): FloatArray? {
    if (!init()) return null
    val rgba = Mat()
    Utils.bitmapToMat(bitmap, rgba)
    val r = detecterRgba(rgba, 1000.0)
    rgba.release()
    return r
  }

  /**
   * Point d'entrée : segmentation par le modèle si elle est disponible, sinon la
   * détection classique par les bords. rgba : image 8 bits 4 canaux, à l'endroit.
   */
  fun detecterRgba(rgba: Mat, cote: Double): FloatArray? {
    if (!init()) return null
    val s = cote / max(rgba.cols(), rgba.rows())
    val petit = Mat()
    if (s < 1) Imgproc.resize(rgba, petit, Size(rgba.cols() * s, rgba.rows() * s), 0.0, 0.0, Imgproc.INTER_AREA)
    else rgba.copyTo(petit)
    val rgb = Mat(); val gris = Mat()
    Imgproc.cvtColor(petit, rgb, Imgproc.COLOR_RGBA2RGB)
    Imgproc.cvtColor(petit, gris, Imgproc.COLOR_RGBA2GRAY)
    petit.release()
    val r = Segmenteur.detecter(rgb, gris) ?: detecter(gris, cote)
    rgb.release(); gris.release()
    return r
  }

  /**
   * Détection sur la photo prise : cadre trouvé sur une version de 1000 px, puis chaque côté
   * recalé sur une version de 2400 px, dans une bande étroite autour du premier cadre. Les
   * coins gagnent en précision (une erreur d'un pixel à 1000 px en vaut quatre sur la photo) :
   * moins de liseré sombre et de texte rogné. `secours` : cadre du direct, si la photo ne donne rien.
   */
  fun detecterPrecis(bmp: Bitmap, secours: FloatArray? = null): FloatArray? {
    if (!init()) return secours
    val petite = reduire(bmp, 1000)
    val trouve = try { detecter(petite) } finally { if (petite !== bmp) petite.recycle() }
    val base = trouve ?: secours ?: return null
    return try { affinerPrecis(bmp, base) } catch (_: Throwable) { base }
  }

  private fun affinerPrecis(bmp: Bitmap, coins: FloatArray): FloatArray {
    val moyenne = reduire(bmp, 2400)
    val rgba = Mat(); val gris = Mat()
    try {
      Utils.bitmapToMat(moyenne, rgba)
      Imgproc.cvtColor(rgba, gris, Imgproc.COLOR_RGBA2GRAY)
      // le cadre est déjà juste à ~0,5 % près : bande de ±0,6 % de la diagonale (≈ 18 px)
      return recaler(gris, coins, 0.006)
    } finally {
      rgba.release(); gris.release()
      if (moyenne !== bmp) moyenne.recycle()
    }
  }

  private fun reduire(b: Bitmap, cote: Int): Bitmap {
    val s = cote.toFloat() / max(b.width, b.height)
    if (s >= 1f) return b
    return Bitmap.createScaledBitmap(b, max(1, (b.width * s).roundToInt()), max(1, (b.height * s).roundToInt()), true)
  }

  /** Coins (pixels, ordre hg, hd, bd, bg) à plat pour Format. */
  fun aPlat(q: Array<Point>, sx: Double = 1.0, sy: Double = 1.0) =
    DoubleArray(8) { if (it % 2 == 0) q[it / 2].x * sx else q[it / 2].y * sy }

  /** Recalage seul (sans le modèle) d'un cadre connu sur une nouvelle image RGBA. */
  fun recalerRgba(rgba: Mat, coins: FloatArray): FloatArray {
    val gris = Mat()
    Imgproc.cvtColor(rgba, gris, Imgproc.COLOR_RGBA2GRAY)
    val r = recaler(gris, coins)
    gris.release()
    return r
  }

  /**
   * Recale un quadrilatère approximatif (venu du modèle, en 256×256) sur les vrais bords
   * de l'image : pour chaque côté, on prend les pixels de contour (Canny) tout proches
   * et on y ajuste une droite. Les coins deviennent l'intersection des droites voisines.
   */
  fun recaler(gris: Mat, coins: FloatArray, tolerance: Double = 0.018): FloatArray {
    val w = gris.cols().toDouble(); val h = gris.rows().toDouble()
    val p = Array(4) { Point(coins[it * 2] * w, coins[it * 2 + 1] * h) }
    val diag = hypot(w, h)
    val tol = tolerance * diag
    val flou = Mat()
    Imgproc.GaussianBlur(gris, flou, Size(5.0, 5.0), 0.0)
    val med = mediane(flou)
    val bords = Mat()
    Imgproc.Canny(flou, bords, max(10.0, 0.5 * med), max(40.0, 1.2 * med))
    // seuls les bords dans une bande autour du cadre comptent : pas les milliers de pixels du texte
    val bande = Mat.zeros(bords.size(), CvType.CV_8U)
    val contour = MatOfPoint(*p)
    Imgproc.polylines(bande, listOf(contour), true, Scalar(255.0), max(3, (2 * tol).roundToInt() + 1))
    Core.bitwise_and(bords, bande, bords)
    contour.release(); bande.release()
    val nz = MatOfPoint()
    Core.findNonZero(bords, nz)
    val points = if (nz.empty()) emptyArray() else nz.toArray()
    flou.release(); bords.release(); nz.release()
    val r = affiner(p, points, tol, exigeant = true)
    return FloatArray(8) { if (it % 2 == 0) (r[it / 2].x / w).toFloat() else (r[it / 2].y / h).toFloat() }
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
    Imgproc.findContours(binaire, contours, hier, Imgproc.RETR_LIST, Imgproc.CHAIN_APPROX_NONE)
    hier.release()
    // un contour qui couvre presque toute l'image, c'est le bord de l'image, pas une feuille
    val aireMax = binaire.rows() * binaire.cols() * 0.92
    val tries = contours
      .map { it to Imgproc.contourArea(it) }
      .filter { it.second >= aireMin && it.second <= aireMax }
      .sortedByDescending { it.second }
      .take(6)
    // Le plus grand quadrilatère l'emporte, mais une feuille aux proportions d'une A4 compte
    // 30 % de plus : la feuille plutôt que le sous-main, le livre ou l'écran autour d'elle.
    val w = binaire.cols().toDouble(); val h = binaire.rows().toDouble()
    var retenu: Array<Point>? = null
    var sonContour: Array<Point>? = null
    var score = 0.0
    for ((c, _) in tries) {
      val tous = c.toArray()
      val c2f = MatOfPoint2f(*tous)
      val perim = Imgproc.arcLength(c2f, true)
      for (eps in doubleArrayOf(0.02, 0.03, 0.045)) {
        val approx = MatOfPoint2f()
        Imgproc.approxPolyDP(c2f, approx, eps * perim, true)
        val pts = approx.toArray()
        approx.release()
        if (pts.size != 4) continue
        // MatOfPoint temporaire libéré tout de suite : appelé à chaque image du direct
        val quad = MatOfPoint(*pts)
        val aire = Imgproc.contourArea(quad)
        val bon = Imgproc.isContourConvex(quad) && aire >= aireMin
        quad.release()
        if (!bon) continue
        val q = ordonner(pts)
        val sc = aire * (if (Format.estA4(Format.proportions(aPlat(q), w, h))) 1.3 else 1.0)
        if (sc > score) { score = sc; retenu = q; sonContour = tous }
        break
      }
      c2f.release()
    }
    contours.forEach { it.release() }
    return retenu?.let { affiner(it, sonContour!!) }
  }

  // ---------- affinage des coins par ajustement de droites ----------

  private fun distSegment(p: Point, a: Point, b: Point): Double {
    val dx = b.x - a.x; val dy = b.y - a.y
    val l2 = dx * dx + dy * dy
    val t = if (l2 == 0.0) 0.0 else (((p.x - a.x) * dx + (p.y - a.y) * dy) / l2).coerceIn(0.0, 1.0)
    return hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
  }

  /** Droite (vx, vy, x0, y0) ajustée sur les points d'un côté, ou null. */
  private fun droite(points: List<Point>): DoubleArray? {
    if (points.size < 8) return null
    val m = MatOfPoint2f(*points.toTypedArray())
    val ligne = Mat()
    Imgproc.fitLine(m, ligne, Imgproc.DIST_HUBER, 0.0, 0.01, 0.01)
    val r = DoubleArray(4)
    for (i in 0 until 4) r[i] = ligne.get(i, 0)[0]
    m.release(); ligne.release()
    return r
  }

  private fun intersection(a: DoubleArray, b: DoubleArray): Point? {
    val det = a[0] * b[1] - a[1] * b[0]
    if (abs(det) < 1e-6) return null
    val t = ((b[2] - a[2]) * b[1] - (b[3] - a[3]) * b[0]) / det
    return Point(a[2] + t * a[0], a[3] + t * a[1])
  }

  /**
   * exigeant = false : points d'un contour (tous pertinents) ; un côté sans points annule l'affinage.
   * exigeant = true : pixels de bords de toute l'image ; un côté trop peu soutenu garde sa
   * position d'origine au lieu d'annuler les trois autres.
   */
  private fun affiner(coins: Array<Point>, contour: Array<Point>, tolerance: Double? = null, exigeant: Boolean = false): Array<Point> {
    val cotes = List(4) { ArrayList<Point>() }
    val longueurs = DoubleArray(4) { i -> val a = coins[i]; val b = coins[(i + 1) % 4]; hypot(b.x - a.x, b.y - a.y) }
    val tol = tolerance ?: (0.03 * longueurs.average())
    for (p in contour) {
      var meilleur = -1; var dmin = Double.MAX_VALUE
      for (i in 0 until 4) {
        val d = distSegment(p, coins[i], coins[(i + 1) % 4])
        if (d < dmin) { dmin = d; meilleur = i }
      }
      if (dmin > tol) continue
      // ignorer les abords des coins (arrondis, ombre portée)
      val a = coins[meilleur]; val b = coins[(meilleur + 1) % 4]
      val marge = 0.1 * longueurs[meilleur]
      if (hypot(p.x - a.x, p.y - a.y) < marge || hypot(p.x - b.x, p.y - b.y) < marge) continue
      cotes[meilleur].add(p)
    }
    val lignes = cotes.mapIndexed { i, pts ->
      val assez = !exigeant || pts.size >= 0.25 * longueurs[i]
      val d = if (assez) droite(pts) else null
      if (d != null || !exigeant) d else {
        // côté mal soutenu : la droite passant par ses deux coins d'origine
        val a = coins[i]; val b = coins[(i + 1) % 4]; val l = max(1e-6, longueurs[i])
        doubleArrayOf((b.x - a.x) / l, (b.y - a.y) / l, a.x, a.y)
      }
    }
    if (lignes.any { it == null }) return coins
    val diag = hypot(coins[2].x - coins[0].x, coins[2].y - coins[0].y)
    return Array(4) { i ->
      // coin i = intersection du côté précédent (i-1 → i) et du côté i (i → i+1)
      val p = intersection(lignes[(i + 3) % 4]!!, lignes[i]!!)
      if (p == null || hypot(p.x - coins[i].x, p.y - coins[i].y) > 0.06 * diag) coins[i] else p
    }
  }

  fun ordonner(p: Array<Point>): Array<Point> {
    val hg = p.minByOrNull { it.x + it.y }!!
    val bd = p.maxByOrNull { it.x + it.y }!!
    val hd = p.minByOrNull { it.y - it.x }!!
    val bg = p.maxByOrNull { it.y - it.x }!!
    return arrayOf(hg, hd, bd, bg)
  }

  /** Coins qui sont ceux de l'image entière (pas de cadre : rien à redresser ni à rogner). */
  private fun imageEntiere(c: FloatArray): Boolean {
    val ref = floatArrayOf(0f, 0f, 1f, 0f, 1f, 1f, 0f, 1f)
    return (0 until 8).all { abs(c[it] - ref[it]) < 0.002f }
  }

  /**
   * Redresse la zone délimitée par les coins normalisés, aux vraies proportions de la feuille
   * (la perspective est défaite, voir Format) et calée exactement sur l'A4 ou la carte d'identité
   * quand elle en est proche. Un liseré de 0,25 % est rogné tout autour : le bord du papier et
   * son ombre ne laissent plus de trait sombre.
   */
  fun redresser(entree: Mat, coins: FloatArray): Mat {
    val w = entree.cols().toDouble()
    val h = entree.rows().toDouble()
    val p = Array(4) { Point(coins[it * 2] * w, coins[it * 2 + 1] * h) }
    val largeur = max(hypot(p[1].x - p[0].x, p[1].y - p[0].y), hypot(p[2].x - p[3].x, p[2].y - p[3].y))
    val hauteur = max(hypot(p[3].x - p[0].x, p[3].y - p[0].y), hypot(p[2].x - p[1].x, p[2].y - p[1].y))
    var ow: Int; var oh: Int; var marge = 0.0
    if (imageEntiere(coins)) {
      ow = max(1, largeur.roundToInt()); oh = max(1, hauteur.roundToInt())
    } else {
      val r = Format.aimanter(Format.proportions(aPlat(p), w, h))
      // définition : celle du plus grand côté vu sur la photo
      val grand = max(largeur, hauteur)
      ow = max(1, (if (r >= 1) grand else grand * r).roundToInt())
      oh = max(1, (if (r >= 1) grand / r else grand).roundToInt())
      marge = 0.0025 * max(ow, oh)
    }
    val de = MatOfPoint2f(*p)
    // les coins du papier tombent juste hors de l'image de sortie : le liseré est rogné
    val vers = MatOfPoint2f(
      Point(-marge, -marge), Point(ow - 1.0 + marge, -marge),
      Point(ow - 1.0 + marge, oh - 1.0 + marge), Point(-marge, oh - 1.0 + marge),
    )
    val m = Imgproc.getPerspectiveTransform(de, vers)
    val sortie = Mat(oh, ow, entree.type())
    Imgproc.warpPerspective(entree, sortie, m, Size(ow.toDouble(), oh.toDouble()), Imgproc.INTER_CUBIC)
    de.release(); vers.release(); m.release()
    return sortie
  }

  /** Tourne une image de 90/180/270 degrés (sens horaire). */
  fun tourner(img: Mat, degres: Int): Mat {
    if (degres % 360 == 0) return img
    val out = Mat()
    val code = when ((degres % 360 + 360) % 360) {
      90 -> Core.ROTATE_90_CLOCKWISE
      180 -> Core.ROTATE_180
      else -> Core.ROTATE_90_COUNTERCLOCKWISE
    }
    Core.rotate(img, out, code)
    return out
  }
}
