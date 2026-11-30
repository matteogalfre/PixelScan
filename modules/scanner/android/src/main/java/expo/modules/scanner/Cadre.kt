package expo.modules.scanner

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.view.View

/**
 * Le cadre bleu dessiné par-dessus l'aperçu. Les coins glissent vers la dernière
 * détection à chaque image affichée, pour un mouvement fluide même si l'analyse
 * tourne moins vite que l'écran.
 */
class Cadre(context: Context) : View(context) {
  private val bleu = Color.parseColor("#7CF3D0")
  private val trait = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeWidth = 3f * resources.displayMetrics.density
    strokeJoin = Paint.Join.ROUND
    color = bleu
  }
  private val fond = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val point = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL; color = bleu }
  private val chemin = Path()

  /** Coins cibles, en pixels de cette vue. */
  @Volatile private var cible: FloatArray? = null
  private var affiche: FloatArray? = null
  private var opacite = 0f
  /** 0..1 : remplissage pendant que la feuille reste immobile. */
  @Volatile var progression = 0f

  fun viser(coins: FloatArray?) {
    cible = coins
    postInvalidateOnAnimation()
  }

  override fun onDraw(canvas: Canvas) {
    val c = cible
    val a = affiche
    var encore = false
    if (c != null) {
      if (a == null) affiche = c.copyOf()
      else for (i in 0 until 8) {
        val d = c[i] - a[i]
        a[i] += d * 0.55f
        if (kotlin.math.abs(d) > 0.5f) encore = true
      }
      if (opacite < 1f) { opacite = (opacite + 0.15f).coerceAtMost(1f); encore = true }
    } else if (opacite > 0f) {
      opacite = (opacite - 0.12f).coerceAtLeast(0f); encore = true
    }
    val p = affiche
    if (p != null && opacite > 0f) {
      chemin.reset()
      chemin.moveTo(p[0], p[1])
      for (i in 1 until 4) chemin.lineTo(p[i * 2], p[i * 2 + 1])
      chemin.close()
      val alphaFond = (40 + 90 * progression) * opacite
      fond.color = Color.argb(alphaFond.toInt(), 124, 243, 208)
      canvas.drawPath(chemin, fond)
      trait.alpha = (255 * opacite).toInt()
      canvas.drawPath(chemin, trait)
      point.alpha = trait.alpha
      val r = 6f * resources.displayMetrics.density
      for (i in 0 until 4) canvas.drawCircle(p[i * 2], p[i * 2 + 1], r, point)
    }
    if (c == null && opacite == 0f) affiche = null
    if (encore) postInvalidateOnAnimation()
  }
}
