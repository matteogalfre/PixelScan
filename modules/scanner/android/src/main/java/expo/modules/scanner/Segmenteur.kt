package expo.modules.scanner

import android.content.Context
import android.util.Log
import org.opencv.core.Core
import org.opencv.core.CvType
import org.opencv.core.Mat
import org.opencv.core.MatOfPoint
import org.opencv.core.MatOfPoint2f
import org.opencv.core.Point
import org.opencv.core.Scalar
import org.opencv.core.Size
import org.opencv.imgproc.Imgproc
import org.tensorflow.lite.Interpreter
import org.tensorflow.lite.gpu.CompatibilityList
import org.tensorflow.lite.gpu.GpuDelegate
import android.os.SystemClock
import java.nio.ByteBuffer
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.nio.ByteOrder
import kotlin.math.max

/**
 * Détection par segmentation : le modèle de FairScan (DeepLabV3+ / MobileNetV2, GPL-3.0,
 * https://github.com/pynicolas/fairscan-segmentation-model) donne pour chaque pixel la
 * probabilité qu'il appartienne au document. On en tire le quadrilatère, puis
 * Detecteur.recaler() colle chaque côté aux vrais bords de l'image.
 *
 * Entrée du modèle : RGB float32 NHWC, (x - 127,5) / 127,5. Sortie : carte H×W dans [0, 1].
 */
object Segmenteur {
  private const val TAG = "PixelScan"
  private var interprete: Interpreter? = null
  private var entreeW = 0
  private var entreeH = 0
  private var sortieW = 0
  private var sortieH = 0
  private var entree: ByteBuffer? = null
  private var sortie: ByteBuffer? = null
  private var echec = false

  /**
   * Toute l'inférence passe par ce fil unique : le délégué GPU doit tourner sur le fil
   * qui l'a créé. Le direct, la photo et l'import partagent donc ce fil.
   */
  private val fil = Executors.newSingleThreadExecutor { r -> Thread(r, "pixelscan-modele") }
  private var gpu: GpuDelegate? = null
  var surGpu = false
    private set
  private var nb = 0
  private var cumulMs = 0L

  fun init(ctx: Context): Boolean = fil.submit(Callable { initSurFil(ctx) }).get()

  /**
   * Lance le chargement du modèle sans l'attendre (ouverture du viseur, fil principal) :
   * les inférences passent par le même fil, donc après lui.
   */
  fun prechauffer(ctx: Context) {
    val app = ctx.applicationContext
    fil.execute { initSurFil(app) }
  }

  private fun initSurFil(ctx: Context): Boolean {
    if (interprete != null) return true
    if (echec) return false
    return try {
      val octets = ctx.assets.open("fairscan-segmentation-model.tflite").use { it.readBytes() }
      val modele = ByteBuffer.allocateDirect(octets.size).order(ByteOrder.nativeOrder()).put(octets)
      modele.rewind()
      var i: Interpreter? = null
      // 1) carte graphique si l'appareil la prend en charge
      try {
        // la liste de compatibilité ignore certains GPU récents (Xclipse du S24) : on essaie
        // quand même, et une inférence d'essai valide le délégué avant de s'en servir
        val compat = CompatibilityList()
        val d = if (compat.isDelegateSupportedOnThisDevice) GpuDelegate(compat.bestOptionsForThisDevice) else GpuDelegate()
        val essai = Interpreter(modele, Interpreter.Options().addDelegate(d))
        val e0 = essai.getInputTensor(0).shape(); val s0 = essai.getOutputTensor(0).shape()
        val ein = ByteBuffer.allocateDirect(4 * e0[1] * e0[2] * 3).order(ByteOrder.nativeOrder())
        val sout = ByteBuffer.allocateDirect(4 * s0[1] * s0[2]).order(ByteOrder.nativeOrder())
        essai.run(ein, sout)
        i = essai; gpu = d; surGpu = true
      } catch (t: Throwable) {
        Log.w(TAG, "GPU indisponible, passage au processeur", t)
        gpu?.close(); gpu = null; surGpu = false; i = null
      }
      // 2) sinon le processeur
      if (i == null) { modele.rewind(); i = Interpreter(modele, Interpreter.Options().apply { numThreads = 4 }) }
      val e = i.getInputTensor(0).shape()   // [1, H, W, 3]
      val s = i.getOutputTensor(0).shape()  // [1, H, W, 1]
      entreeH = e[1]; entreeW = e[2]; sortieH = s[1]; sortieW = s[2]
      entree = ByteBuffer.allocateDirect(4 * entreeW * entreeH * 3).order(ByteOrder.nativeOrder())
      sortie = ByteBuffer.allocateDirect(4 * sortieW * sortieH).order(ByteOrder.nativeOrder())
      interprete = i
      Log.i(TAG, "modèle chargé sur ${if (surGpu) "GPU" else "processeur"} : entrée ${entreeW}x$entreeH")
      true
    } catch (t: Throwable) {
      Log.e(TAG, "modèle indisponible, repli sur la détection classique", t)
      echec = true
      false
    }
  }

  /** Carte de probabilité (CV_32F, sortieH×sortieW) pour une image RGB 8 bits à l'endroit. */
  private fun carte(rgb: Mat): Mat? = fil.submit(Callable { carteSurFil(rgb) }).get()

  private fun carteSurFil(rgb: Mat): Mat? {
    val i = interprete ?: return null
    val debut = SystemClock.elapsedRealtime()
    val petit = Mat()
    Imgproc.resize(rgb, petit, Size(entreeW.toDouble(), entreeH.toDouble()), 0.0, 0.0, Imgproc.INTER_LINEAR)
    val flottant = Mat()
    petit.convertTo(flottant, CvType.CV_32FC3, 1 / 127.5, -1.0)
    petit.release()
    val valeurs = FloatArray(entreeW * entreeH * 3)
    flottant.get(0, 0, valeurs)
    flottant.release()
    val e = entree!!; e.rewind(); e.asFloatBuffer().put(valeurs)
    val s = sortie!!; s.rewind()
    try {
      i.run(e, s)
    } catch (t: Throwable) {
      Log.e(TAG, "inférence en échec", t)
      return null
    }
    s.rewind()
    val proba = FloatArray(sortieW * sortieH)
    s.asFloatBuffer().get(proba)
    val m = Mat(sortieH, sortieW, CvType.CV_32F)
    m.put(0, 0, proba)
    Core.min(m, Scalar(1.0), m)
    Core.max(m, Scalar(0.0), m)
    cumulMs += SystemClock.elapsedRealtime() - debut
    if (++nb % 60 == 0) { Log.d(TAG, "modèle : ${cumulMs / 60} ms (${if (surGpu) "GPU" else "processeur"})"); cumulMs = 0 }
    return m
  }

  /**
   * Coins normalisés [hg, hd, bd, bg] du document, ou null.
   * rgb : image à l'endroit ; gris : la même en niveaux de gris (pour le recalage), même taille.
   */
  fun detecter(rgb: Mat, gris: Mat): FloatArray? {
    val p = carte(rgb) ?: return null
    try {
      val quad = meilleurQuad(p, rgb.cols().toDouble(), rgb.rows().toDouble()) ?: return null
      val coins = FloatArray(8) { if (it % 2 == 0) (quad[it / 2].x / p.cols()).toFloat() else (quad[it / 2].y / p.rows()).toFloat() }
      return Detecteur.recaler(gris, coins)
    } finally {
      p.release()
    }
  }

  /**
   * Essaie plusieurs seuils et garde le quadrilatère qui épouse le mieux la carte ; à accord
   * presque égal, celui qui a les proportions d'une A4 (iw × ih : taille de l'image analysée,
   * la carte du modèle étant carrée).
   */
  private fun meilleurQuad(proba: Mat, iw: Double, ih: Double): Array<Point>? {
    val octets = Mat()
    proba.convertTo(octets, CvType.CV_8U, 255.0)
    Imgproc.GaussianBlur(octets, octets, Size(3.0, 3.0), 0.0)
    val aire = proba.rows() * proba.cols().toDouble()
    val noyau = Imgproc.getStructuringElement(Imgproc.MORPH_ELLIPSE, Size(5.0, 5.0))
    var meilleur: Array<Point>? = null
    var score = 0.0
    var accordRetenu = 0.0
    val sx = iw / proba.cols(); val sy = ih / proba.rows()
    for (seuil in doubleArrayOf(0.5, 0.7, 0.85, 0.95)) {
      val bin = Mat()
      Imgproc.threshold(octets, bin, seuil * 255, 255.0, Imgproc.THRESH_BINARY)
      Imgproc.morphologyEx(bin, bin, Imgproc.MORPH_CLOSE, noyau)
      Imgproc.morphologyEx(bin, bin, Imgproc.MORPH_OPEN, noyau)
      val q = quadDuMasque(bin, aire * 0.05)
      bin.release()
      if (q != null) {
        val a = accord(q, proba)
        val sc = a * (if (Format.estA4(Format.proportions(Detecteur.aPlat(q, sx, sy), iw, ih))) 1.06 else 1.0)
        if (sc > score) { score = sc; meilleur = q; accordRetenu = a }
      }
    }
    octets.release(); noyau.release()
    return if (accordRetenu > 0.6) meilleur else null
  }

  private fun quadDuMasque(bin: Mat, aireMin: Double): Array<Point>? {
    val contours = ArrayList<MatOfPoint>()
    val hier = Mat()
    Imgproc.findContours(bin, contours, hier, Imgproc.RETR_EXTERNAL, Imgproc.CHAIN_APPROX_NONE)
    hier.release()
    val plus = contours.maxByOrNull { Imgproc.contourArea(it) }
    if (plus == null || Imgproc.contourArea(plus) < aireMin) { contours.forEach { it.release() }; return null }
    val c2f = MatOfPoint2f(*plus.toArray())
    // enveloppe convexe : un doigt ou une agrafe qui mord le bord ne casse plus le contour
    val enveloppeIdx = org.opencv.core.MatOfInt()
    Imgproc.convexHull(plus, enveloppeIdx)
    val pts = plus.toArray()
    val enveloppe = MatOfPoint2f(*enveloppeIdx.toArray().map { pts[it] }.toTypedArray())
    val perim = Imgproc.arcLength(enveloppe, true)
    var quad: Array<Point>? = null
    for (eps in doubleArrayOf(0.02, 0.03, 0.04, 0.06)) {
      val approx = MatOfPoint2f()
      Imgproc.approxPolyDP(enveloppe, approx, eps * perim, true)
      val a = approx.toArray()
      approx.release()
      if (a.size == 4) { quad = Detecteur.ordonner(a); break }
    }
    if (quad == null) {
      // repli : rectangle d'aire minimale
      val r = Imgproc.minAreaRect(c2f)
      val sommets = arrayOfNulls<Point>(4)
      r.points(sommets)
      quad = Detecteur.ordonner(sommets.requireNoNulls())
    }
    c2f.release(); enveloppe.release(); enveloppeIdx.release()
    contours.forEach { it.release() }
    return quad
  }

  /** Part de l'image où quad et carte sont d'accord (type IoU). */
  private fun accord(q: Array<Point>, proba: Mat): Double {
    val masque = Mat.zeros(proba.size(), CvType.CV_8U)
    val poly = MatOfPoint(*q)
    Imgproc.fillConvexPoly(masque, poly, Scalar(255.0))
    poly.release()
    val dedans = Mat()
    Imgproc.threshold(proba, dedans, 0.5, 255.0, Imgproc.THRESH_BINARY)
    dedans.convertTo(dedans, CvType.CV_8U)
    val inter = Mat(); val union = Mat()
    Core.bitwise_and(masque, dedans, inter)
    Core.bitwise_or(masque, dedans, union)
    val r = Core.countNonZero(inter).toDouble() / max(1, Core.countNonZero(union))
    masque.release(); dedans.release(); inter.release(); union.release()
    return r
  }
}
