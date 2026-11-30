package expo.modules.scanner

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import org.json.JSONObject

/**
 * Dessine signature(s) et textes sur une page.
 * Coordonnées normalisées par la largeur de la page (x, y, largeur, taille) ;
 * y est normalisé par la hauteur. Les traits de la signature sont normalisés par la
 * largeur de leur cadre (x ∈ 0..1, y ∈ 0..ratio).
 */
object Annotations {
  fun appliquer(ctx: Context, src: String, dest: String, json: String) {
    val donnees = JSONObject(json)
    val base = Rendu.charger(ctx, src)
    val bmp = base.copy(Bitmap.Config.ARGB_8888, true)
    base.recycle()
    val toile = Canvas(bmp)
    val w = bmp.width.toFloat(); val h = bmp.height.toFloat()
    val signature = donnees.optJSONObject("signature")
    val elements = donnees.getJSONArray("elements")
    for (i in 0 until elements.length()) {
      val e = elements.getJSONObject(i)
      val couleur = Color.parseColor(e.optString("couleur", "#101828"))
      val x = e.getDouble("x").toFloat() * w
      val y = e.getDouble("y").toFloat() * h
      when (e.getString("type")) {
        "signature" -> if (signature != null) dessinerSignature(toile, signature, x, y, e.getDouble("largeur").toFloat() * w, couleur)
        "texte" -> dessinerTexte(toile, e.optString("texte"), x, y, e.getDouble("taille").toFloat() * w, couleur)
      }
    }
    Rendu.ecrireJpeg(bmp, dest, 92)
    bmp.recycle()
  }

  private fun dessinerSignature(toile: Canvas, sig: JSONObject, x: Float, y: Float, largeur: Float, couleur: Int) {
    val traits = sig.getJSONArray("traits")
    val p = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeCap = Paint.Cap.ROUND
      strokeJoin = Paint.Join.ROUND
      strokeWidth = largeur * sig.optDouble("epaisseur", 0.012).toFloat()
      color = couleur
    }
    for (t in 0 until traits.length()) {
      val pts = traits.getJSONArray(t)
      if (pts.length() < 2) continue
      val chemin = Path()
      val px = { k: Int -> x + pts.getDouble(k).toFloat() * largeur }
      val py = { k: Int -> y + pts.getDouble(k + 1).toFloat() * largeur }
      chemin.moveTo(px(0), py(0))
      if (pts.length() == 2) chemin.lineTo(px(0) + 0.5f, py(0))
      // courbe lissée : on passe par le milieu de chaque segment
      var k = 2
      while (k + 1 < pts.length()) {
        val mx = (px(k - 2) + px(k)) / 2; val my = (py(k - 2) + py(k)) / 2
        chemin.quadTo(px(k - 2), py(k - 2), mx, my)
        k += 2
      }
      chemin.lineTo(px(pts.length() - 2), py(pts.length() - 2))
      toile.drawPath(chemin, p)
    }
  }

  private fun dessinerTexte(toile: Canvas, texte: String, x: Float, y: Float, taille: Float, couleur: Int) {
    val p = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      textSize = taille
      color = couleur
      typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL)
    }
    val fm = p.fontMetrics
    // même placement que l'aperçu (hauteur de ligne 1,25 : demi-interligne au-dessus)
    var ligne = y + taille * 0.125f - fm.ascent
    for (l in texte.split("\n")) {
      toile.drawText(l, x, ligne, p)
      ligne += taille * 1.25f
    }
  }
}
