package expo.modules.scanner

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Matrix
import android.os.SystemClock
import android.util.Log
import android.util.Size
import android.widget.FrameLayout
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import org.opencv.core.CvType
import org.opencv.core.Mat
import org.opencv.imgproc.Imgproc
import org.opencv.core.Size as CvSize
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.Executor
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import kotlin.math.abs
import kotlin.math.max

class ScannerView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override val shouldUseAndroidLayout = true

  private val onDetection by EventDispatcher()
  private val onCapture by EventDispatcher()

  private val conteneur = FrameLayout(context)
  private val apercu = PreviewView(context).apply {
    // La vue a exactement le format de la photo (3:4, réglé côté viseur) : remplir ne rogne rien
    // et ne laisse aucune bande noire.
    scaleType = PreviewView.ScaleType.FILL_CENTER
    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
  }
  private val cadre = Cadre(context)

  // Fil d'analyse : arrêté quand la vue est détachée, recréé si elle est rattachée.
  private var analyse: ExecutorService = Executors.newSingleThreadExecutor()
  private var analyseur: ImageAnalysis? = null
  private var fournisseur: ProcessCameraProvider? = null
  private var camera: Camera? = null
  private var prise: ImageCapture? = null

  var autoCapture = false
  private var torche = false

  // État de la détection (fil d'analyse)
  private var coins: FloatArray? = null        // normalisés, lissés
  private var depuisStable = 0L                 // instant où la feuille s'est immobilisée
  private var derniereVue = 0L                  // dernière détection réussie
  private var verrou = false                    // après une prise auto : attendre une autre feuille
  private var coinsPrise: FloatArray? = null
  private var dernierePrise = 0L
  @Volatile private var enPrise = false
  private var etatEmis = ""
  private var imageW = 0                        // dimensions de l'image d'analyse, à l'endroit
  private var imageH = 0

  init {
    conteneur.addView(apercu, FrameLayout.LayoutParams(-1, -1))
    conteneur.addView(cadre, FrameLayout.LayoutParams(-1, -1))
    addView(conteneur, LayoutParams(-1, -1))
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (analyse.isShutdown) {
      analyse = Executors.newSingleThreadExecutor()
      enPrise = false // une prise interrompue par le détachement ne doit pas bloquer les suivantes
    }
    demarrer()
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    fournisseur?.unbindAll()
    analyseur?.clearAnalyzer()
    analyseur = null
    camera = null
    analyse.shutdown() // les tâches déjà reçues finissent, le fil s'arrête ensuite
  }

  /**
   * Résultat d'une prise : sur le fil d'analyse, ou sur un fil à part s'il vient d'être arrêté
   * (vue détachée pendant la prise) plutôt que de faire échouer CameraX.
   */
  private val executeurPrise = Executor { r ->
    try {
      analyse.execute(r)
    } catch (_: RejectedExecutionException) {
      Thread(r, "pixelscan-prise").start()
    }
  }

  fun setTorch(on: Boolean) {
    torche = on
    camera?.cameraControl?.enableTorch(on)
  }

  private fun demarrer() {
    // modèle chargé à la première ouverture du viseur, sans bloquer le fil principal
    Segmenteur.prechauffer(context)
    val proprio = appContext.currentActivity as? LifecycleOwner ?: return
    val futur = ProcessCameraProvider.getInstance(context)
    futur.addListener({
      val pcp = futur.get()
      fournisseur = pcp
      // vue détachée entre-temps : ne pas rallumer la caméra sur un fil d'analyse arrêté
      val fil = analyse
      if (!isAttachedToWindow || fil.isShutdown) return@addListener
      val format43 = AspectRatioStrategy(androidx.camera.core.AspectRatio.RATIO_4_3, AspectRatioStrategy.FALLBACK_RULE_AUTO)
      val preview = Preview.Builder()
        .setResolutionSelector(ResolutionSelector.Builder().setAspectRatioStrategy(format43).build())
        .build()
        .also { it.surfaceProvider = apercu.surfaceProvider }
      val ia = ImageAnalysis.Builder()
        .setResolutionSelector(
          ResolutionSelector.Builder()
            .setAspectRatioStrategy(format43)
            .setResolutionStrategy(ResolutionStrategy(Size(640, 480), ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER))
            .build()
        )
        .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
        .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
        .build()
        .also { it.setAnalyzer(fil, ::analyser) }
      analyseur = ia
      // ~12 Mpx (4000×3000, en repères du capteur) ou la taille 4:3 juste en dessous : assez pour un
      // document, sans manque de mémoire sur les capteurs de 50 à 200 Mpx.
      val capture = ImageCapture.Builder()
        .setResolutionSelector(
          ResolutionSelector.Builder()
            .setAspectRatioStrategy(format43)
            .setResolutionStrategy(ResolutionStrategy(Size(4000, 3000), ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER))
            .build()
        )
        .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
        .build()
      prise = capture
      try {
        pcp.unbindAll()
        camera = pcp.bindToLifecycle(proprio, CameraSelector.DEFAULT_BACK_CAMERA, preview, ia, capture)
        camera?.cameraControl?.enableTorch(torche)
      } catch (e: Exception) {
        onDetection(mapOf("found" to false, "stable" to false, "error" to (e.message ?: "camera")))
      }
    }, ContextCompat.getMainExecutor(context))
  }

  // ---------- analyse en direct ----------

  private var octets = ByteArray(0)
  private var nbImages = 0
  private var cumulMs = 0L

  private fun analyser(image: ImageProxy) {
    val debut = SystemClock.elapsedRealtime()
    try {
      Detecteur.init() // OpenCV, chargé ici au premier besoin (hors du fil principal)
      val plan = image.planes[0]
      val w = image.width
      val h = image.height
      val buf = plan.buffer
      val pas = plan.rowStride
      val ligne = w * 4
      if (octets.size != ligne * h) octets = ByteArray(ligne * h)
      if (pas == ligne) buf.get(octets, 0, ligne * h)
      else for (y in 0 until h) { buf.position(y * pas); buf.get(octets, y * ligne, ligne) }
      val brut = Mat(h, w, CvType.CV_8UC4)
      brut.put(0, 0, octets)
      // réduire d'abord, tourner ensuite : la rotation porte sur moins de pixels
      val s = 560.0 / max(w, h)
      val petit = Mat()
      Imgproc.resize(brut, petit, CvSize(w * s, h * s), 0.0, 0.0, Imgproc.INTER_AREA)
      brut.release()
      val droit = Detecteur.tourner(petit, image.imageInfo.rotationDegrees)
      imageW = droit.cols(); imageH = droit.rows()
      // Le modèle une image sur deux ; entre-temps, on recale juste le cadre précédent sur
      // les bords de la nouvelle image (≈ 3 fois plus rapide) : le cadre suit deux fois plus souvent.
      val precedent = coins
      val trouve = if (nbImages % 2 == 1 && precedent != null) Detecteur.recalerRgba(droit, precedent)
        else Detecteur.detecterRgba(droit, 560.0)
      if (droit !== petit) droit.release()
      petit.release()
      suivre(trouve)
    } catch (_: Throwable) {
    } finally {
      image.close()
      cumulMs += SystemClock.elapsedRealtime() - debut
      if (++nbImages % 60 == 0) {
        Log.d("PixelScan", "analyse : ${cumulMs / 60} ms par image")
        cumulMs = 0
      }
    }
  }

  private fun ecart(a: FloatArray, b: FloatArray): Float {
    var m = 0f
    for (i in 0 until 8) m = max(m, abs(a[i] - b[i]))
    return m
  }

  private fun suivre(trouve: FloatArray?) {
    val maintenant = SystemClock.elapsedRealtime()
    val precedent = coins
    if (trouve != null) {
      derniereVue = maintenant
      val d = if (precedent == null) 1f else ecart(precedent, trouve)
      when {
        // grand saut : nouvelle feuille, on suit tout de suite
        precedent == null || d > 0.08f -> { coins = trouve; depuisStable = maintenant }
        // micro-tremblement : on garde la position, le cadre ne frétille pas
        d < 0.006f -> {}
        // mouvement réel : on suit presque entièrement (peu de retard)
        else -> {
          coins = FloatArray(8) { precedent[it] * 0.25f + trouve[it] * 0.75f }
          if (d > 0.015f) depuisStable = maintenant
        }
      }
    } else if (maintenant - derniereVue > 350) {
      coins = null
      depuisStable = maintenant
    }

    val c = coins
    // déverrouiller la prise auto quand la feuille a changé ou disparu
    if (verrou) {
      val cp = coinsPrise
      if (c == null || cp == null || ecart(c, cp) > 0.08f) verrou = false
    }
    val immobile = if (c != null) maintenant - depuisStable else 0L
    val stable = c != null && immobile >= 250
    val progression = if (c != null && autoCapture && !verrou) ((immobile - 250) / 900f).coerceIn(0f, 1f) else 0f
    cadre.progression = progression
    cadre.viser(c?.let { versVue(it) })

    val etat = "${c != null}|$stable|$verrou"
    if (etat != etatEmis) {
      etatEmis = etat
      post { onDetection(mapOf("found" to (c != null), "stable" to stable, "waiting" to verrou)) }
    }

    if (autoCapture && !verrou && !enPrise && c != null && progression >= 1f && maintenant - dernierePrise > 1200) {
      verrou = true
      coinsPrise = c.copyOf()
      post { prendre(true) }
    }
  }

  /** Coins normalisés de l'image d'analyse → pixels de l'aperçu (FILL_CENTER). */
  private fun versVue(n: FloatArray): FloatArray {
    val vw = conteneur.width.toFloat()
    val vh = conteneur.height.toFloat()
    if (vw == 0f || imageW == 0) return FloatArray(8)
    val s = max(vw / imageW, vh / imageH)
    val dw = imageW * s
    val dh = imageH * s
    val ox = (vw - dw) / 2
    val oy = (vh - dh) / 2
    return FloatArray(8) { if (it % 2 == 0) n[it] * dw + ox else n[it] * dh + oy }
  }

  // ---------- prise de vue ----------

  fun capture() = post { prendre(false) }

  private fun prendre(auto: Boolean) {
    val ic = prise ?: return
    if (enPrise) return
    enPrise = true
    dernierePrise = SystemClock.elapsedRealtime()
    val coinsDirect = coins?.copyOf()
    onDetection(mapOf("found" to (coinsDirect != null), "stable" to true, "capturing" to true))
    ic.takePicture(executeurPrise, object : ImageCapture.OnImageCapturedCallback() {
      override fun onCaptureSuccess(image: ImageProxy) {
        try {
          val rot = image.imageInfo.rotationDegrees
          var bmp = image.toBitmap()
          image.close()
          if (rot != 0) {
            val m = Matrix().apply { postRotate(rot.toFloat()) }
            val r = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, m, true)
            bmp.recycle(); bmp = r
          }
          // Détection refaite sur la photo nette ; à défaut, les coins du direct.
          val petite = reduire(bmp, 1000)
          val c = Detecteur.detecter(petite) ?: coinsDirect
          if (petite !== bmp) petite.recycle()
          val dossier = File(context.cacheDir, "prises").apply { mkdirs() }
          val f = File(dossier, "p_${System.currentTimeMillis()}.jpg")
          FileOutputStream(f).use { bmp.compress(Bitmap.CompressFormat.JPEG, 92, it) }
          val w = bmp.width; val h = bmp.height
          bmp.recycle()
          val resultat = mapOf(
            "uri" to "file://${f.absolutePath}",
            "width" to w, "height" to h,
            "corners" to (c?.map { it.toDouble() } ?: listOf(0.0, 0.0, 1.0, 0.0, 1.0, 1.0, 0.0, 1.0)),
            "detected" to (c != null),
            "auto" to auto,
          )
          post { onCapture(resultat) }
        } catch (e: Throwable) {
          post { onCapture(mapOf("error" to (e.message ?: "capture"))) }
        } finally {
          enPrise = false
          etatEmis = ""
        }
      }

      override fun onError(e: ImageCaptureException) {
        enPrise = false
        etatEmis = ""
        post { onCapture(mapOf("error" to (e.message ?: "capture"))) }
      }
    })
  }

  private fun reduire(b: Bitmap, cote: Int): Bitmap {
    val s = cote.toFloat() / max(b.width, b.height)
    if (s >= 1f) return b
    return Bitmap.createScaledBitmap(b, (b.width * s).toInt(), (b.height * s).toInt(), true)
  }
}
