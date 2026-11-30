package expo.modules.scanner

import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.cos.COSName
import com.tom_roush.pdfbox.multipdf.PDFMergerUtility
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.PDPageContentStream
import com.tom_roush.pdfbox.pdmodel.encryption.AccessPermission
import com.tom_roush.pdfbox.pdmodel.encryption.StandardProtectionPolicy
import com.tom_roush.pdfbox.pdmodel.font.PDType1Font
import com.tom_roush.pdfbox.pdmodel.graphics.image.JPEGFactory
import com.tom_roush.pdfbox.pdmodel.graphics.image.PDImageXObject
import java.io.File
import java.io.InputStream
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Outils sur des PDF existants, sans les transformer en images : le texte, les liens et
 * le vectoriel restent intacts (fusion, pages, mot de passe, numérotation). Seule la
 * compression touche aux images qu'ils contiennent.
 */
object OutilsPdf {
  private var pret = false
  private fun init(ctx: Context) { if (!pret) { PDFBoxResourceLoader.init(ctx); pret = true } }

  private fun ouvrir(ctx: Context, uri: String): InputStream {
    val u = Uri.parse(uri)
    return if (u.scheme == "content") ctx.contentResolver.openInputStream(u)!! else File(u.path ?: uri).inputStream()
  }

  private fun charger(ctx: Context, uri: String, motDePasse: String? = null): PDDocument {
    init(ctx)
    return ouvrir(ctx, uri).use { if (motDePasse != null) PDDocument.load(it, motDePasse) else PDDocument.load(it) }
  }

  private fun ecrire(doc: PDDocument, dest: String): Long {
    val f = File(dest); f.parentFile?.mkdirs()
    doc.save(f)
    doc.close()
    return f.length()
  }

  fun taille(ctx: Context, uri: String): Long {
    val u = Uri.parse(uri)
    if (u.scheme != "content") return File(u.path ?: uri).length()
    return ctx.contentResolver.openFileDescriptor(u, "r")?.use { it.statSize } ?: -1
  }

  /** Nombre de pages, ou -1 si le PDF est protégé par un mot de passe. */
  fun pages(ctx: Context, uri: String): Int = try {
    charger(ctx, uri).use { it.numberOfPages }
  } catch (e: com.tom_roush.pdfbox.pdmodel.encryption.InvalidPasswordException) { -1 }

  fun fusionner(ctx: Context, uris: List<String>, dest: String): Long {
    init(ctx)
    val m = PDFMergerUtility()
    for (u in uris) m.addSource(ouvrir(ctx, u))
    File(dest).parentFile?.mkdirs()
    m.destinationFileName = dest
    m.mergeDocuments(null)
    return File(dest).length()
  }

  /**
   * Nouveau PDF fait des pages choisies, dans l'ordre donné, chacune tournée de `rotation`
   * degrés en plus : sert à retirer, réordonner, pivoter et extraire des pages.
   */
  fun organiser(ctx: Context, uri: String, pages: List<Int>, rotations: List<Int>, dest: String): Long {
    val src = charger(ctx, uri)
    val sortie = PDDocument()
    pages.forEachIndexed { i, n ->
      val page = sortie.importPage(src.getPage(n))
      val r = ((page.rotation + (rotations.getOrNull(i) ?: 0)) % 360 + 360) % 360
      page.rotation = r
    }
    val taille = ecrire(sortie, dest)
    src.close()
    return taille
  }

  /** Recompresse les images du PDF (le texte n'est pas touché). niveau : 0 légère, 1 moyenne, 2 forte. */
  fun compresser(ctx: Context, uri: String, niveau: Int, dest: String): Long {
    val (cote, qualite) = when (niveau) { 0 -> 2200 to 0.8f; 1 -> 1600 to 0.65f; else -> 1100 to 0.5f }
    val doc = charger(ctx, uri)
    val faits = HashMap<COSName, PDImageXObject>()
    for (page in doc.pages) {
      val res = page.resources ?: continue
      for (nom in res.xObjectNames.toList()) {
        val x = res.getXObject(nom) as? PDImageXObject ?: continue
        val remplace = faits[nom] ?: run {
          val bmp = x.image ?: return@run null
          val s = cote.toFloat() / max(bmp.width, bmp.height)
          val petit = if (s < 1f) Bitmap.createScaledBitmap(bmp, (bmp.width * s).roundToInt(), (bmp.height * s).roundToInt(), true) else bmp
          val opaque = if (petit.hasAlpha()) {
            val b = Bitmap.createBitmap(petit.width, petit.height, Bitmap.Config.ARGB_8888)
            android.graphics.Canvas(b).apply { drawColor(android.graphics.Color.WHITE); drawBitmap(petit, 0f, 0f, null) }
            b
          } else petit
          JPEGFactory.createFromImage(doc, opaque, qualite).also { faits[nom] = it }
        } ?: continue
        res.put(nom, remplace)
      }
    }
    return ecrire(doc, dest)
  }

  fun proteger(ctx: Context, uri: String, motDePasse: String, dest: String): Long {
    val doc = charger(ctx, uri)
    val politique = StandardProtectionPolicy(motDePasse, motDePasse, AccessPermission())
    politique.encryptionKeyLength = 256
    doc.protect(politique)
    return ecrire(doc, dest)
  }

  fun deverrouiller(ctx: Context, uri: String, motDePasse: String, dest: String): Long {
    val doc = charger(ctx, uri, motDePasse)
    doc.isAllSecurityToBeRemoved = true
    return ecrire(doc, dest)
  }

  /** « 1 / 12 » en bas au centre de chaque page. */
  fun numeroter(ctx: Context, uri: String, dest: String): Long {
    val doc = charger(ctx, uri)
    val total = doc.numberOfPages
    val police = PDType1Font.HELVETICA
    doc.pages.forEachIndexed { i, page ->
      val boite = page.mediaBox
      val texte = "${i + 1} / $total"
      val taille = 10f
      val largeur = police.getStringWidth(texte) / 1000 * taille
      PDPageContentStream(doc, page, PDPageContentStream.AppendMode.APPEND, true, true).use { cs ->
        cs.beginText()
        cs.setFont(police, taille)
        cs.setNonStrokingColor(0.35f, 0.35f, 0.35f)
        cs.newLineAtOffset(boite.lowerLeftX + (boite.width - largeur) / 2, boite.lowerLeftY + 18f)
        cs.showText(texte)
        cs.endText()
      }
    }
    return ecrire(doc, dest)
  }
}
