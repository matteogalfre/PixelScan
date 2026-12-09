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
      val angle = e.optDouble("angle", 0.0).toFloat()
      when (e.getString("type")) {
        "signature" -> (e.optJSONObject("signature") ?: signature)?.let {
          val l = e.getDouble("largeur").toFloat() * w
          tourne(toile, angle, x + l / 2, y + l * it.getDouble("ratio").toFloat() / 2) {
            dessinerSignature(toile, it, x, y, l, couleur)
          }
        }
        // caviardage : un aplat opaque, fondu dans l'image (le texte dessous n'existe plus dans l'export)
        "masque" -> {
          val p = Paint().apply { style = Paint.Style.FILL; color = couleur }
          val l = e.optDouble("largeur", 0.3).toFloat() * w
          val ht = e.optDouble("hauteur", 0.05).toFloat() * h
          toile.drawRect(x, y, x + l, y + ht, p)
        }
        "texte" -> {
          val p = peinture(e.getDouble("taille").toFloat() * w, couleur, e.optString("police", "sans"), e.optBoolean("gras", false))
          val l = lignes(e.optString("texte"), p, w - x - w * 0.01f)
          val bw = l.maxOfOrNull { p.measureText(it) } ?: 0f
          val bh = l.size * p.textSize * 1.25f
          tourne(toile, angle, x + bw / 2, y + bh / 2) { dessinerTexte(toile, l, x, y, p) }
        }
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

  /** Dessine `dessin` tourné de `angle` degrés autour de (cx, cy). */
  private inline fun tourne(toile: Canvas, angle: Float, cx: Float, cy: Float, dessin: () -> Unit) {
    if (angle == 0f) { dessin(); return }
    toile.save()
    toile.rotate(angle, cx, cy)
    dessin()
    toile.restore()
  }

  private fun peinture(taille: Float, couleur: Int, police: String, gras: Boolean): Paint {
    val famille = when (police) { "serif" -> Typeface.SERIF; "mono" -> Typeface.MONOSPACE; else -> Typeface.SANS_SERIF }
    return Paint(Paint.ANTI_ALIAS_FLAG).apply {
      textSize = taille
      color = couleur
      typeface = Typeface.create(famille, if (gras) Typeface.BOLD else Typeface.NORMAL)
    }
  }

  private fun dessinerTexte(toile: Canvas, l: List<String>, x: Float, y: Float, p: Paint) {
    val taille = p.textSize
    // même placement que l'aperçu (hauteur de ligne 1,25 : demi-interligne au-dessus)
    var ligne = y + taille * 0.125f - p.fontMetrics.ascent
    for (s in l) {
      toile.drawText(s, x, ligne, p)
      ligne += taille * 1.25f
    }
  }

  /** Coupe le texte en lignes qui tiennent dans la largeur (au mot, sinon à la lettre). */
  private fun lignes(texte: String, p: Paint, largeur: Float): List<String> {
    val sortie = ArrayList<String>()
    for (paragraphe in texte.split("\n")) {
      var courante = ""
      for (mot in paragraphe.split(" ")) {
        val essai = if (courante.isEmpty()) mot else "$courante $mot"
        if (p.measureText(essai) <= largeur || courante.isEmpty() && p.measureText(mot) <= largeur) { courante = essai; continue }
        if (courante.isNotEmpty()) sortie += courante
        var reste = mot
        while (p.measureText(reste) > largeur && reste.length > 1) {
          var n = reste.length
          while (n > 1 && p.measureText(reste, 0, n) > largeur) n--
          sortie += reste.substring(0, n); reste = reste.substring(n)
        }
        courante = reste
      }
      sortie += courante
    }
    return sortie
  }
}
