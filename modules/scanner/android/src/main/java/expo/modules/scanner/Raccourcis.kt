package expo.modules.scanner

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat

/**
 * Raccourcis : appui long sur l'icône (« Scanner », « Carte d'identité ») et tuile des
 * réglages rapides. Tous rouvrent l'app avec une action à elle ; le JS lit le type demandé
 * (raccourciRecu / onRaccourci) une fois l'app déverrouillée.
 */
object Raccourcis {
  const val ACTION = "expo.modules.scanner.RACCOURCI"
  const val TYPE = "raccourci"

  fun intent(ctx: Context, type: String): Intent? {
    val lanceur = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: return null
    return Intent(ACTION)
      .setComponent(lanceur.component)
      .putExtra(TYPE, type)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
  }

  /** Type demandé par cet intent (« scan », « carte »), ou null. */
  fun type(intent: Intent?): String? =
    if (intent?.action == ACTION) intent.getStringExtra(TYPE)?.takeIf { it == "scan" || it == "carte" } else null

  fun installer(ctx: Context) {
    val liste = listOfNotNull(
      raccourci(ctx, "scan", R.string.pixelscan_raccourci_scan, R.drawable.pixelscan_raccourci_scan),
      raccourci(ctx, "carte", R.string.pixelscan_raccourci_carte, R.drawable.pixelscan_raccourci_carte),
    )
    ShortcutManagerCompat.setDynamicShortcuts(ctx, liste)
  }

  private fun raccourci(ctx: Context, type: String, libelle: Int, icone: Int): ShortcutInfoCompat? {
    val i = intent(ctx, type) ?: return null
    return ShortcutInfoCompat.Builder(ctx, type)
      .setShortLabel(ctx.getString(libelle))
      .setIcon(IconCompat.createWithResource(ctx, icone))
      .setIntent(i)
      .build()
  }
}

/** Tuile « Scanner » des réglages rapides : ouvre directement le viseur. */
class TuileScan : TileService() {
  override fun onStartListening() {
    qsTile?.apply { state = Tile.STATE_INACTIVE; updateTile() }
  }

  override fun onClick() {
    val i = Raccourcis.intent(this, "scan") ?: return
    val lancer = {
      if (Build.VERSION.SDK_INT >= 34) {
        startActivityAndCollapse(PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
      } else {
        @Suppress("DEPRECATION")
        startActivityAndCollapse(i)
      }
    }
    if (isLocked) unlockAndRun { lancer() } else lancer()
  }
}
