import expo.modules.scanner.Format;

/**
 * Vérifie Format.proportions sur des feuilles projetées par une caméra simulée (sténopé) :
 * A4 et carte vues sous divers angles, distances et focales. Lancer : ./run.sh
 */
public class FormatTest {
  static int echecs = 0;

  /** Projette une feuille de w × h mm, tournée (inclinaisons ax, ay, rotation az en degrés), à distance z mm. */
  static double[] projeter(double w, double h, double ax, double ay, double az, double z, double dx, double dy, double f, double iw, double ih) {
    double[][] coins = { { -w / 2, -h / 2 }, { w / 2, -h / 2 }, { w / 2, h / 2 }, { -w / 2, h / 2 } };
    double a = Math.toRadians(ax), b = Math.toRadians(ay), c = Math.toRadians(az);
    double[] q = new double[8];
    for (int i = 0; i < 4; i++) {
      double x = coins[i][0], y = coins[i][1], zz = 0;
      // rotation autour de z, puis x, puis y
      double x1 = x * Math.cos(c) - y * Math.sin(c), y1 = x * Math.sin(c) + y * Math.cos(c);
      double y2 = y1 * Math.cos(a) - zz * Math.sin(a), z2 = y1 * Math.sin(a) + zz * Math.cos(a);
      double x3 = x1 * Math.cos(b) + z2 * Math.sin(b), z3 = -x1 * Math.sin(b) + z2 * Math.cos(b);
      double X = x3 + dx, Y = y2 + dy, Z = z3 + z;
      q[2 * i] = f * X / Z + iw / 2;
      q[2 * i + 1] = f * Y / Z + ih / 2;
    }
    return q;
  }

  static void verifier(String nom, double attendu, double[] q, double iw, double ih, double tolerance) {
    double r = Format.proportions(q, iw, ih);
    double naif = Format.mesure(q);
    double ecart = Math.abs(r / attendu - 1);
    boolean ok = ecart <= tolerance;
    if (!ok) echecs++;
    System.out.printf("%s %-44s vrai %.4f  calculé %.4f (%.1f %%)  mesuré %.4f (%.1f %%)  calé %.4f%n",
      ok ? "ok " : "ÉCHEC", nom, attendu, r, 100 * ecart, naif, 100 * Math.abs(naif / attendu - 1), Format.aimanter(r));
  }

  public static void main(String[] a) {
    double iw = 3000, ih = 4000; // photo portrait de téléphone
    double f = Format.FOCALE * 4000; // focale d'un téléphone (≈ 25 mm équivalent)
    double a4 = 210.0 / 297.0;
    // de face
    verifier("A4 de face", a4, projeter(210, 297, 0, 0, 0, 380, 0, 0, f, iw, ih), iw, ih, 0.01);
    verifier("A4 de face, légèrement tournée", a4, projeter(210, 297, 0, 0, 8, 380, 0, 0, f, iw, ih), iw, ih, 0.01);
    // inclinaisons courantes : téléphone pas tout à fait à plat
    for (double t : new double[] { 10, 20, 30, 40 }) {
      verifier("A4 inclinée " + (int) t + "° (haut loin)", a4, projeter(210, 297, t, 0, 0, 400, 0, 0, f, iw, ih), iw, ih, 0.02);
      verifier("A4 inclinée " + (int) t + "° en biais + rotation", a4, projeter(210, 297, t, t / 2, 5, 400, 20, -15, f, iw, ih), iw, ih, 0.02);
    }
    // feuille décentrée dans l'image
    verifier("A4 30° décentrée", a4, projeter(210, 297, 30, 10, 0, 450, 60, 80, f, iw, ih), iw, ih, 0.02);
    // autre focale que celle supposée (photo importée d'un autre appareil) : erreur limitée, calage A4 gardé
    verifier("A4 25°, vraie focale 0,62", a4, projeter(210, 297, 25, 8, 0, 330, 0, 0, 0.62 * 4000, iw, ih), iw, ih, 0.05);
    verifier("A4 25°, vraie focale 0,85", a4, projeter(210, 297, 25, 8, 0, 450, 0, 0, 0.85 * 4000, iw, ih), iw, ih, 0.05);
    // paysage
    verifier("A4 paysage 20°", 297.0 / 210.0, projeter(297, 210, 20, 5, 0, 420, 0, 0, f, iw, ih), iw, ih, 0.02);
    // carte d'identité de près
    verifier("Carte 15°", 85.6 / 53.98, projeter(85.6, 53.98, 15, 5, 0, 140, 0, 0, f, iw, ih), iw, ih, 0.02);
    // ticket de caisse (format inconnu) : ne doit pas être calé sur l'A4
    double ticket = 80.0 / 230.0;
    verifier("Ticket 20° (pas d'aimantation)", ticket, projeter(80, 230, 20, 0, 0, 350, 0, 0, f, iw, ih), iw, ih, 0.02);
    double cale = Format.aimanter(Format.proportions(projeter(80, 230, 20, 0, 0, 350, 0, 0, f, iw, ih), iw, ih));
    if (Math.abs(cale / ticket - 1) > 0.02) { echecs++; System.out.println("ÉCHEC ticket calé à tort : " + cale); }
    // coins tremblés (détection imparfaite, σ = 4 px), 5 à 40°, feuille décentrée : le calage A4 doit tenir
    java.util.Random hasard = new java.util.Random(1);
    int cales = 0, naifs = 0;
    for (int k = 0; k < 500; k++) {
      double[] q = projeter(210, 297, 5 + hasard.nextDouble() * 35, hasard.nextDouble() * 16 - 8, hasard.nextDouble() * 10 - 5,
        380 + hasard.nextDouble() * 120, hasard.nextDouble() * 60 - 30, hasard.nextDouble() * 60 - 30, f, iw, ih);
      for (int i = 0; i < 8; i++) q[i] += hasard.nextGaussian() * 4;
      if (Format.aimanter(Format.proportions(q, iw, ih)) == 1 / Format.A4) cales++;
      if (Format.aimanter(Format.mesure(q)) == 1 / Format.A4) naifs++;
    }
    System.out.printf("A4 bruitées calées sur A4 : %d / 500 (avec la simple mesure des côtés : %d / 500)%n", cales, naifs);
    if (cales < 490) echecs++;
    System.out.println(echecs == 0 ? "\nTout est bon." : "\n" + echecs + " échec(s).");
    System.exit(echecs == 0 ? 0 : 1);
  }
}
