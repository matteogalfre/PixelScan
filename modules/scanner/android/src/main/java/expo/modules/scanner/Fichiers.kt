package expo.modules.scanner

import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.FileProvider
import java.io.File

/** Fournisseur de fichiers propre à l'app (nom distinct pour ne pas entrer en conflit avec d'autres). */
class Fichiers : FileProvider()

object Systeme {
  private fun uriPartage(ctx: Context, chemin: String): Uri =
    FileProvider.getUriForFile(ctx, "${ctx.packageName}.fichiers", File(chemin))

  /** Ouvre la feuille de partage Android pour un ou plusieurs fichiers. */
  fun partager(ctx: Context, chemins: List<String>, mime: String, titre: String) {
    val uris = ArrayList(chemins.map { uriPartage(ctx, it) })
    val intent = if (uris.size == 1) {
      Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, uris[0])
    } else {
      Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
    }
    intent.type = mime
    intent.putExtra(Intent.EXTRA_SUBJECT, titre)
    val clip = ClipData.newRawUri(titre, uris[0])
    for (u in uris.drop(1)) clip.addItem(ClipData.Item(u))
    intent.clipData = clip
    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    val choix = Intent.createChooser(intent, titre).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    ctx.startActivity(choix)
  }

  /**
   * Copie un fichier dans Téléchargements/PixelScan (sans permission sur Android 10+).
   * Rend « PixelScan/<nom final> » : Android peut renommer (« doc (1).pdf ») si le nom est
   * pris ; l'interface ajoute « Téléchargements » ou « Downloads » selon la langue.
   */
  fun enregistrer(ctx: Context, chemin: String, nom: String, mime: String): String {
    val valeurs = ContentValues().apply {
      put(MediaStore.Downloads.DISPLAY_NAME, nom)
      put(MediaStore.Downloads.MIME_TYPE, mime)
      put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/PixelScan")
      put(MediaStore.Downloads.IS_PENDING, 1)
    }
    val res = ctx.contentResolver
    val uri = try {
      res.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, valeurs)
    } catch (e: Exception) {
      throw ErreurScanner(Erreurs.ENREGISTREMENT, Erreurs.detail(e), e)
    } ?: throw ErreurScanner(Erreurs.ENREGISTREMENT, "MediaStore insert returned null")
    try {
      val sortie = res.openOutputStream(uri) ?: throw java.io.IOException("cannot open output stream")
      sortie.use { out -> File(chemin).inputStream().use { it.copyTo(out) } }
      valeurs.clear()
      valeurs.put(MediaStore.Downloads.IS_PENDING, 0)
      res.update(uri, valeurs, null, null)
    } catch (e: Throwable) {
      // pas de fichier à moitié écrit dans Téléchargements
      runCatching { res.delete(uri, null, null) }
      throw if (e is OutOfMemoryError) Erreurs.coder(e) else ErreurScanner(Erreurs.ENREGISTREMENT, Erreurs.detail(e), e)
    }
    // nom réellement retenu par Android, une fois le fichier publié
    val final = try {
      res.query(uri, arrayOf(MediaStore.MediaColumns.DISPLAY_NAME), null, null, null)?.use { c ->
        if (c.moveToFirst()) c.getString(0) else null
      }
    } catch (_: Exception) { null }
    return "PixelScan/${final?.takeIf { it.isNotBlank() } ?: nom}"
  }
}
