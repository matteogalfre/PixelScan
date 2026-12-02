package expo.modules.scanner

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import java.io.File
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

object Pdf {
  /**
   * Rend chaque page d'un PDF en JPEG (grand côté = cote px, fond blanc).
   * Rend la liste [chemin, largeur, hauteur] des pages.
   */
  fun importer(ctx: Context, uri: String, dossier: String, cote: Int): List<Map<String, Any>> {
    val u = Uri.parse(uri)
    val pfd: ParcelFileDescriptor = if (u.scheme == "content")
        ctx.contentResolver.openFileDescriptor(u, "r") ?: throw java.io.FileNotFoundException(uri)
      else ParcelFileDescriptor.open(File(u.path ?: uri), ParcelFileDescriptor.MODE_READ_ONLY)
    val sortie = ArrayList<Map<String, Any>>()
    File(dossier).mkdirs()
    pfd.use { fd ->
      PdfRenderer(fd).use { rendu ->
        for (i in 0 until rendu.pageCount) {
          rendu.openPage(i).use { page ->
            val s = cote.toFloat() / max(page.width, page.height)
            val w = (page.width * s).roundToInt(); val h = (page.height * s).roundToInt()
            val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            val chemin = "$dossier/pdf_${System.currentTimeMillis()}_$i.jpg"
            try {
              bmp.eraseColor(Color.WHITE)
              page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
              Rendu.ecrireJpeg(bmp, chemin, 92)
            } finally {
              bmp.recycle()
            }
            sortie += mapOf("chemin" to chemin, "largeur" to w, "hauteur" to h)
          }
        }
      }
    }
    return sortie
  }

  /**
   * Recto et verso d'une carte sur une page A4 à 300 dpi, à taille réelle
   * (85,6 × 54 mm, format ID-1) : recto dans le tiers haut, verso dans le tiers bas.
   */
  fun composerCarte(ctx: Context, recto: String, verso: String, dest: String) {
    val pw = 2480; val ph = 3508 // A4 à 300 dpi
    val page = Bitmap.createBitmap(pw, ph, Bitmap.Config.ARGB_8888)
    try {
      page.eraseColor(Color.WHITE)
      val toile = Canvas(page)
      val peinture = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
      val carteW = 85.6f / 25.4f * 300f; val carteH = 54f / 25.4f * 300f
      for ((n, chemin) in listOf(recto, verso).withIndex()) {
        var bmp = Rendu.charger(ctx, chemin, 2000)
        // la carte est en paysage : on la couche si la photo est en portrait
        if (bmp.height > bmp.width) {
          val m = android.graphics.Matrix().apply { postRotate(-90f) }
          val r = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, m, true); bmp.recycle(); bmp = r
        }
        val s = min(carteW / bmp.width, carteH / bmp.height)
        val w = bmp.width * s; val h = bmp.height * s
        val cy = if (n == 0) ph * 0.3f else ph * 0.66f
        val dst = RectF((pw - w) / 2, cy - h / 2, (pw + w) / 2, cy + h / 2)
        try { toile.drawBitmap(bmp, null, dst, peinture) } finally { bmp.recycle() }
      }
      Rendu.ecrireJpeg(page, dest, 92)
    } finally {
      page.recycle()
    }
  }
}
