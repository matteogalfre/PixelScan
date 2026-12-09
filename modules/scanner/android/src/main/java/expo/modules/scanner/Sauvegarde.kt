package expo.modules.scanner

import android.content.Context
import android.net.Uri
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.io.RandomAccessFile
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.zip.Deflater
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/**
 * Sauvegarde de tous les documents dans un seul fichier, et restauration.
 *
 * Sans mot de passe : un ZIP ordinaire (pixelscan-sauvegarde.json + docs/…), qu'on peut ouvrir
 * sur un ordinateur. Avec mot de passe : ce ZIP chiffré, dans le format
 *   « PXSC » · version (1) · sel (16) · IV (16) · données AES-256-CTR · HMAC-SHA256 (32)
 * Clés tirées du mot de passe par PBKDF2-HMAC-SHA256. Le HMAC couvre tout ce qui le précède et
 * il est vérifié avant de déchiffrer : un mauvais mot de passe ou un fichier abîmé ne donne
 * jamais une restauration à moitié fausse. Le tout en flux : pas de limite de taille en mémoire.
 *
 * Les réglages (verrou, code) ne sont pas sauvegardés : une restauration ne change pas le
 * verrou du téléphone qui la reçoit.
 */
object Sauvegarde {
  private const val MANIFESTE = "pixelscan-sauvegarde.json"
  private val MAGIE = byteArrayOf('P'.code.toByte(), 'X'.code.toByte(), 'S'.code.toByte(), 'C'.code.toByte())
  private val ZIP = byteArrayOf(0x50, 0x4B, 0x03, 0x04)
  private const val ITERATIONS = 210_000
  private const val TETE = 4 + 1 + 16 + 16
  private const val TAG = 32
  private const val TAMPON = 1 shl 16

  private fun garder(f: File, racine: File): Boolean {
    val rel = f.relativeTo(racine).invariantSeparatorsPath
    return rel != "reglages.json" && !rel.endsWith(".tmp") && !rel.endsWith(".bak") && !rel.startsWith("index.abime_")
  }

  /** Crée la sauvegarde de `racine` dans `dest` ; rend sa taille en octets. */
  fun creer(ctx: Context, racine: String, dest: String, manifeste: String, motDePasse: String?): Long {
    val r = File(racine)
    val sortie = File(dest).apply { parentFile?.mkdirs() }
    val protege = !motDePasse.isNullOrEmpty()
    val zip = if (protege) File(ctx.cacheDir, "sauvegarde_${System.nanoTime()}.zip") else sortie
    try {
      ZipOutputStream(BufferedOutputStream(FileOutputStream(zip), TAMPON)).use { z ->
        // les photos sont déjà compressées : les recompresser coûterait du temps pour rien
        z.setLevel(Deflater.NO_COMPRESSION)
        z.putNextEntry(ZipEntry(MANIFESTE))
        z.write(manifeste.toByteArray(Charsets.UTF_8))
        z.closeEntry()
        r.walkTopDown().filter { it.isFile && garder(it, r) }.forEach { f ->
          z.putNextEntry(ZipEntry("docs/${f.relativeTo(r).invariantSeparatorsPath}").apply { time = f.lastModified() })
          f.inputStream().use { it.copyTo(z, TAMPON) }
          z.closeEntry()
        }
      }
      if (protege) chiffrer(zip, sortie, motDePasse!!)
    } catch (t: Throwable) {
      sortie.delete()
      throw t
    } finally {
      if (protege) zip.delete()
    }
    return sortie.length()
  }

  private fun cles(motDePasse: String, sel: ByteArray): Pair<SecretKeySpec, SecretKeySpec> {
    val k = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
      .generateSecret(PBEKeySpec(motDePasse.toCharArray(), sel, ITERATIONS, 512)).encoded
    return SecretKeySpec(k.copyOfRange(0, 32), "AES") to SecretKeySpec(k.copyOfRange(32, 64), "HmacSHA256")
  }

  private fun chiffrer(src: File, dest: File, motDePasse: String) {
    val hasard = SecureRandom()
    val sel = ByteArray(16).also(hasard::nextBytes)
    val iv = ByteArray(16).also(hasard::nextBytes)
    val (kc, km) = cles(motDePasse, sel)
    val c = Cipher.getInstance("AES/CTR/NoPadding").apply { init(Cipher.ENCRYPT_MODE, kc, IvParameterSpec(iv)) }
    val mac = Mac.getInstance("HmacSHA256").apply { init(km) }
    BufferedOutputStream(FileOutputStream(dest), TAMPON).use { out ->
      val tete = MAGIE + byteArrayOf(1) + sel + iv
      out.write(tete); mac.update(tete)
      src.inputStream().use { inp ->
        val buf = ByteArray(TAMPON)
        while (true) {
          val n = inp.read(buf)
          if (n < 0) break
          c.update(buf, 0, n)?.let { if (it.isNotEmpty()) { out.write(it); mac.update(it) } }
        }
      }
      c.doFinal()?.let { if (it.isNotEmpty()) { out.write(it); mac.update(it) } }
      out.write(mac.doFinal())
    }
  }

  private fun ouvrir(ctx: Context, uri: String): InputStream {
    val u = Uri.parse(uri)
    return if (u.scheme == "content") ctx.contentResolver.openInputStream(u) ?: throw java.io.FileNotFoundException(uri)
    else File(u.path ?: uri).inputStream()
  }

  /** true si la sauvegarde est chiffrée (mot de passe à demander) ; ERR_BACKUP si ce n'en est pas une. */
  fun chiffree(ctx: Context, uri: String): Boolean {
    val tete = ByteArray(4)
    val n = ouvrir(ctx, uri).use { s -> var lu = 0; while (lu < 4) { val k = s.read(tete, lu, 4 - lu); if (k < 0) break; lu += k }; lu }
    return when {
      n == 4 && tete.contentEquals(MAGIE) -> true
      n == 4 && tete.contentEquals(ZIP) -> false
      else -> throw ErreurScanner(Erreurs.SAUVEGARDE, "not a PixelScan backup")
    }
  }

  /**
   * Vérifie la sauvegarde et range son contenu dans `dossier` (vidé avant). Rend le manifeste.
   * Mauvais mot de passe ou fichier modifié : ERR_PASSWORD. Pas une sauvegarde : ERR_BACKUP.
   */
  fun ouvrir(ctx: Context, uri: String, dossier: String, motDePasse: String?): String {
    val brut = File(ctx.cacheDir, "restauration_${System.nanoTime()}.bin")
    val clair = File(ctx.cacheDir, "restauration_${System.nanoTime()}.zip")
    try {
      ouvrir(ctx, uri).use { inp -> FileOutputStream(brut).use { inp.copyTo(it, TAMPON) } }
      val zip = if (chiffree(ctx, brut.absolutePath)) {
        if (motDePasse.isNullOrEmpty()) throw ErreurScanner(Erreurs.MOT_DE_PASSE, "encrypted backup")
        dechiffrer(brut, clair, motDePasse)
        clair
      } else brut
      return extraire(zip, File(dossier))
    } finally {
      brut.delete(); clair.delete()
    }
  }

  private fun dechiffrer(src: File, dest: File, motDePasse: String) {
    val total = src.length()
    if (total < TETE + TAG) throw ErreurScanner(Erreurs.SAUVEGARDE, "truncated backup")
    val tete = ByteArray(TETE)
    val attendu = ByteArray(TAG)
    RandomAccessFile(src, "r").use { f ->
      f.readFully(tete)
      f.seek(total - TAG); f.readFully(attendu)
    }
    if (tete[4] != 1.toByte()) throw ErreurScanner(Erreurs.SAUVEGARDE, "unknown backup version ${tete[4]}")
    val (kc, km) = cles(motDePasse, tete.copyOfRange(5, 21))
    val iv = tete.copyOfRange(21, 37)
    val donnees = total - TAG - TETE
    // 1. le HMAC d'abord : rien n'est déchiffré tant que le fichier n'est pas prouvé intact
    val mac = Mac.getInstance("HmacSHA256").apply { init(km) }
    mac.update(tete)
    parcourir(src, donnees) { b, n -> mac.update(b, 0, n) }
    if (!MessageDigest.isEqual(mac.doFinal(), attendu)) throw ErreurScanner(Erreurs.MOT_DE_PASSE, "wrong password or damaged backup")
    // 2. puis le déchiffrement
    val c = Cipher.getInstance("AES/CTR/NoPadding").apply { init(Cipher.DECRYPT_MODE, kc, IvParameterSpec(iv)) }
    BufferedOutputStream(FileOutputStream(dest), TAMPON).use { out ->
      parcourir(src, donnees) { b, n -> c.update(b, 0, n)?.let { out.write(it) } }
      c.doFinal()?.let { out.write(it) }
    }
  }

  /** Lit les `longueur` octets qui suivent l'en-tête, par blocs. */
  private inline fun parcourir(src: File, longueur: Long, bloc: (ByteArray, Int) -> Unit) {
    BufferedInputStream(src.inputStream(), TAMPON).use { s ->
      var aSauter = TETE.toLong()
      while (aSauter > 0) { val k = s.skip(aSauter); if (k <= 0) break; aSauter -= k }
      val buf = ByteArray(TAMPON)
      var reste = longueur
      while (reste > 0) {
        val n = s.read(buf, 0, minOf(buf.size.toLong(), reste).toInt())
        if (n < 0) break
        bloc(buf, n)
        reste -= n
      }
    }
  }

  private fun extraire(zip: File, dossier: File): String {
    dossier.deleteRecursively()
    dossier.mkdirs()
    val base = dossier.canonicalPath + File.separator
    var manifeste: String? = null
    ZipInputStream(BufferedInputStream(zip.inputStream(), TAMPON)).use { z ->
      while (true) {
        val e = z.nextEntry ?: break
        if (e.isDirectory) continue
        if (e.name == MANIFESTE) { manifeste = z.readBytes().toString(Charsets.UTF_8); continue }
        if (!e.name.startsWith("docs/")) continue
        val cible = File(dossier, e.name.removePrefix("docs/"))
        // pas de « ../ » qui sortirait du dossier de restauration
        if (!cible.canonicalPath.startsWith(base)) throw ErreurScanner(Erreurs.SAUVEGARDE, "invalid entry ${e.name}")
        cible.parentFile?.mkdirs()
        FileOutputStream(cible).use { z.copyTo(it, TAMPON) }
      }
    }
    return manifeste ?: throw ErreurScanner(Erreurs.SAUVEGARDE, "no manifest")
  }
}
