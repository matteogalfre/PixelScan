package expo.modules.scanner

import android.Manifest
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import expo.modules.interfaces.permissions.Permissions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream

class ScannerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("Scanner")

    OnCreate { Detecteur.init() }

    AsyncFunction("requestPermission") { promise: Promise ->
      Permissions.askForPermissionsWithPermissionsManager(appContext.permissions, promise, Manifest.permission.CAMERA)
    }

    /** Redresse une photo selon 4 coins normalisés ; rend l'uri du JPEG obtenu. */
    AsyncFunction("warp") { uri: String, corners: List<Double> ->
      val ctx = appContext.reactContext ?: throw IllegalStateException("contexte")
      val src = BitmapFactory.decodeFile(Uri.parse(uri).path) ?: throw IllegalArgumentException("image illisible")
      val out = Detecteur.redresser(src, FloatArray(8) { corners[it].toFloat() })
      src.recycle()
      val dossier = File(ctx.cacheDir, "pages").apply { mkdirs() }
      val f = File(dossier, "w_${System.currentTimeMillis()}.jpg")
      FileOutputStream(f).use { out.compress(Bitmap.CompressFormat.JPEG, 90, it) }
      val res = mapOf("uri" to "file://${f.absolutePath}", "width" to out.width, "height" to out.height)
      out.recycle()
      res
    }

    View(ScannerView::class) {
      Events("onDetection", "onCapture")
      Prop("torch") { view: ScannerView, on: Boolean -> view.setTorch(on) }
      Prop("autoCapture") { view: ScannerView, on: Boolean -> view.autoCapture = on }
      AsyncFunction("capture") { view: ScannerView -> view.capture() }
    }
  }
}
