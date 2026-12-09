package expo.modules.scanner

import expo.modules.kotlin.exception.CodedException
import kotlinx.coroutines.CancellationException

/**
 * Erreur remontée à l'interface : le message commence par un code stable que le JS traduit,
 * suivi du détail technique en anglais (« ERR_PDF_READ: Error: End-of-File »). Le code est
 * aussi celui de l'erreur côté JS (`e.code`).
 */
class ErreurScanner(code: String, detail: String?, cause: Throwable? = null) :
  CodedException(code, "$code: ${detail?.takeIf { it.isNotBlank() } ?: "unknown"}", cause)

object Erreurs {
  /** PDF protégé ou mauvais mot de passe (InvalidPasswordException de PDFBox seulement). */
  const val MOT_DE_PASSE = "ERR_PASSWORD"
  /** PDF illisible ou corrompu. */
  const val LECTURE_PDF = "ERR_PDF_READ"
  /** Image source absente ou illisible. */
  const val LECTURE_IMAGE = "ERR_IMAGE_READ"
  /** Écriture impossible (Téléchargements, ou stockage de l'app plein). */
  const val ENREGISTREMENT = "ERR_SAVE"
  /** Plus assez de mémoire pour le traitement. */
  const val MEMOIRE = "ERR_MEMORY"
  /** Plus de contexte Android (app en cours de fermeture). */
  const val CONTEXTE = "ERR_CONTEXT"
  /** Fichier qui n'est pas une sauvegarde PixelScan (ou d'une version plus récente). */
  const val SAUVEGARDE = "ERR_BACKUP"
  /** Tout le reste : erreur imprévue. */
  const val INCONNUE = "ERR_UNKNOWN"

  fun detail(t: Throwable): String = t.message?.takeIf { it.isNotBlank() } ?: t.javaClass.simpleName

  /**
   * Donne un code à toute erreur : les nôtres passent telles quelles, le manque de mémoire
   * devient ERR_MEMORY, le reste prend le code par défaut du traitement.
   */
  fun coder(t: Throwable, parDefaut: String = INCONNUE): Throwable = when (t) {
    is ErreurScanner, is CancellationException -> t
    is OutOfMemoryError -> ErreurScanner(MEMOIRE, detail(t), t)
    is com.tom_roush.pdfbox.pdmodel.encryption.InvalidPasswordException -> ErreurScanner(MOT_DE_PASSE, detail(t), t)
    else -> ErreurScanner(parDefaut, detail(t), t)
  }

  inline fun <T> avecCode(parDefaut: String, bloc: () -> T): T =
    try { bloc() } catch (t: Throwable) { throw coder(t, parDefaut) }
}
