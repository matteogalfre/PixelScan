package expo.modules.scanner

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import kotlin.math.hypot
import kotlin.math.min

/**
 * Filigrane anti-fraude : un texte (« Copie pour l'agence X, le 09/12/2026 ») répété en
 * diagonale sur toute la page. Il est fondu dans l'image, pas posé par-dessus : rien à
 * décocher ni à effacer dans le fichier envoyé.
 */
object Filigrane {
  fun appliquer(ctx: Context, src: String, dest: String, texte: String) {
    val base = Rendu.charger(ctx, src)
    val bmp = base.copy(Bitmap.Config.ARGB_8888, true)
    base.recycle()
    try {
      val w = bmp.width.toFloat(); val h = bmp.height.toFloat()
      val p = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        // lisible sans gêner la lecture du document : gris bleuté, à moitié transparent
        textSize = min(w, h) * 0.032f
        color = Color.argb(92, 52, 62, 110)
        typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
      }
      val motif = "${texte.trim()}        "
      val lw = p.measureText(motif).coerceAtLeast(1f)
      val diag = hypot(w, h)
      val toile = Canvas(bmp)
      toile.save()
      toile.rotate(-30f, w / 2, h / 2)
      // en quinconce : une ligne sur deux décalée d'une demi-longueur, pour couvrir toute la page
      var y = h / 2 - diag / 2
      var rang = 0
      while (y < h / 2 + diag / 2 + p.textSize) {
        var x = w / 2 - diag / 2 - (if (rang % 2 == 1) lw / 2 else 0f)
        while (x < w / 2 + diag / 2) {
          toile.drawText(motif, x, y, p)
          x += lw
        }
        y += p.textSize * 3.4f
        rang++
      }
      toile.restore()
      Rendu.ecrireJpeg(bmp, dest, 92)
    } finally {
      bmp.recycle()
    }
  }
}
