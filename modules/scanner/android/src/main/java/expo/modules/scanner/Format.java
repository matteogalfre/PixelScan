package expo.modules.scanner;

/**
 * Vraies proportions d'une feuille photographiée de biais, et formats connus (A4, carte).
 *
 * En Java pur, sans Android ni OpenCV : se teste sur l'ordinateur (voir format-test/).
 *
 * Une feuille vue de biais paraît plus courte qu'elle n'est : mesurer ses côtés sur la photo
 * donne une page tassée (jusqu'à 25 % à 40° d'inclinaison). La méthode de Zhang et He
 * (« Whiteboard scanning and image enhancement », 2007) retrouve le vrai rapport largeur /
 * hauteur à partir des 4 coins et de la focale de l'appareil.
 *
 * La méthode sait aussi tirer la focale du quadrilatère, mais ce calcul est très sensible :
 * 4 px d'erreur sur un coin suffisent à le fausser de 50 %. Avec la focale d'un appareil de
 * téléphone (grand-angle principal, 24 à 26 mm en équivalent 24×36), les essais donnent moins
 * de 3 % d'erreur, et moins de 8 % même avec une focale assez différente (format-test/).
 */
public final class Format {
  private Format() {}

  /** √2 : A4 (et A5, A3). */
  public static final double A4 = Math.sqrt(2.0);
  /** Carte d'identité, bancaire (ID-1) : 85,60 × 53,98 mm. */
  public static final double CARTE = 85.60 / 53.98;

  private static final double[] CONNUS = { A4, CARTE };
  /** Écart relatif accepté pour caler sur un format connu. */
  private static final double[] TOLERANCES = { 0.05, 0.03 };

  private static double[] croix(double[] a, double[] b) {
    return new double[] { a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0] };
  }

  private static double point(double[] a, double[] b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  /**
   * Rapport largeur / hauteur réel de la feuille.
   * q : coins en pixels, ordre haut-gauche, haut-droit, bas-droit, bas-gauche
   * ([x0, y0, … x3, y3]) ; w, h : taille de l'image, dont le centre est supposé sur l'axe optique.
   */
  /**
   * Focale supposée, en fraction du grand côté de l'image : 24 à 26 mm en équivalent 24×36 sur un
   * capteur 4:3 (diagonale = 1,25 × grand côté ; 25 / 43,3 × 1,25 ≈ 0,72).
   */
  public static final double FOCALE = 0.72;

  /**
   * Rapport largeur / hauteur réel de la feuille.
   * q : coins en pixels, ordre haut-gauche, haut-droit, bas-droit, bas-gauche
   * ([x0, y0, … x3, y3]) ; w, h : taille de l'image, dont le centre est supposé sur l'axe optique.
   */
  public static double proportions(double[] q, double w, double h) {
    return proportions(q, w, h, FOCALE * Math.max(w, h));
  }

  /** Idem avec une focale donnée, en pixels. */
  public static double proportions(double[] q, double w, double h, double focale) {
    double[] m1 = { q[0], q[1], 1 }; // haut-gauche
    double[] m2 = { q[2], q[3], 1 }; // haut-droit
    double[] m4 = { q[4], q[5], 1 }; // bas-droit
    double[] m3 = { q[6], q[7], 1 }; // bas-gauche
    double mesure = mesure(q);
    double d2 = point(croix(m2, m4), m3);
    double d3 = point(croix(m3, m4), m2);
    if (Math.abs(d2) < 1e-9 || Math.abs(d3) < 1e-9 || !(focale > 0)) return mesure;
    double k2 = point(croix(m1, m4), m3) / d2;
    double k3 = point(croix(m1, m4), m2) / d3;
    // directions des côtés haut (n2) et gauche (n3), à une échelle commune près
    double[] n2 = { k2 * m2[0] - m1[0], k2 * m2[1] - m1[1], k2 - 1 };
    double[] n3 = { k3 * m3[0] - m1[0], k3 * m3[1] - m1[1], k3 - 1 };
    double u0 = w / 2, v0 = h / 2, f2 = focale * focale;
    double l = norme(n2, u0, v0, f2);
    double c = norme(n3, u0, v0, f2);
    if (!(l > 0) || !(c > 0)) return mesure;
    double r = Math.sqrt(l / c);
    return Double.isFinite(r) && r > 0.05 && r < 20 ? r : mesure;
  }

  private static double norme(double[] n, double u0, double v0, double f2) {
    double x = n[0] - u0 * n[2];
    double y = n[1] - v0 * n[2];
    return (x * x + y * y) / f2 + n[2] * n[2];
  }

  /** Rapport mesuré sur l'image : moyenne des côtés opposés (sans correction de perspective). */
  public static double mesure(double[] q) {
    double haut = Math.hypot(q[2] - q[0], q[3] - q[1]);
    double bas = Math.hypot(q[4] - q[6], q[5] - q[7]);
    double gauche = Math.hypot(q[6] - q[0], q[7] - q[1]);
    double droite = Math.hypot(q[4] - q[2], q[5] - q[3]);
    double hauteur = (gauche + droite) / 2;
    return hauteur > 0 ? (haut + bas) / 2 / hauteur : 1;
  }

  /** Le format connu (même orientation) si r en est assez proche, sinon r tel quel. */
  public static double aimanter(double r) {
    double long_ = Math.max(r, 1 / r);
    for (int i = 0; i < CONNUS.length; i++) {
      if (Math.abs(long_ / CONNUS[i] - 1) <= TOLERANCES[i]) return r >= 1 ? CONNUS[i] : 1 / CONNUS[i];
    }
    return r;
  }

  /** La feuille a-t-elle les proportions d'une A4 (portrait ou paysage) ? */
  public static boolean estA4(double r) {
    return Math.abs(Math.max(r, 1 / r) / A4 - 1) <= 0.06;
  }
}
