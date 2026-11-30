/**
 * Couleur principale du site (Paramètres → Général, clé ui_primary_color) :
 * port de uiPrimaryColor / uiColorMix / uiPrimaryCssOverride et du logo teinté.
 */

/** La couleur si elle est valide (#rrggbb, en minuscules), sinon "" (palette d'origine). */
export function couleurValide(c: string | null | undefined): string {
  const t = String(c ?? "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(t) ? t.toLowerCase() : "";
}

/** Mélange avec du blanc (ratio > 0) ou du noir (ratio < 0). */
export function melangerCouleur(hex: string, ratio: number): string {
  const cible = ratio >= 0 ? 255 : 0;
  const a = Math.abs(ratio);
  const canaux = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  return `#${canaux
    .map((v) =>
      Math.round(v + (cible - v) * a)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function rgb(hex: string): string {
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(",");
}

/** CSS de surcharge des variables primaires ("" pour la couleur d'origine). */
export function cssCouleurPrincipale(couleur: string | null | undefined): string {
  const c = couleurValide(couleur);
  if (!c) return "";
  const dark = melangerCouleur(c, -0.22);
  const l1 = melangerCouleur(c, 0.45);
  const l2 = melangerCouleur(c, 0.25);
  const r = rgb(c);
  const lr = rgb(l1);
  return (
    `:root:root{--primary:${c};--primary-dark:${dark};--primary-dim:rgba(${r},.08);--primary-glow:rgba(${r},.35);--primary-soft:rgba(${r},.5);--ring:0 0 0 3px rgba(${r},.35);}` +
    `:root:root[data-theme="dark"]{--primary:${l1};--primary-dark:${l2};--primary-dim:rgba(${lr},.14);--primary-glow:rgba(${lr},.35);--primary-soft:rgba(${lr},.5);--ring:0 0 0 3px rgba(${lr},.35);}`
  );
}

/** Fond de la page de connexion : dégradé sombre dérivé de la couleur, sinon bleu nuit. */
export function fondConnexion(couleur: string | null | undefined): string {
  const c = couleurValide(couleur);
  return c
    ? `linear-gradient(135deg,${melangerCouleur(c, -0.85)} 0%,${melangerCouleur(c, -0.7)} 55%,${melangerCouleur(c, -0.45)} 100%)`
    : "linear-gradient(135deg,#0f172a 0%,#1e293b 55%,#1e3a6b 100%)";
}

export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="SimCity">
  <defs>
    <linearGradient id="simcity-grad" x1="6" y1="5" x2="58" y2="58" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#6366f1"/>
      <stop offset="1" stop-color="#3b82f6"/>
    </linearGradient>
  </defs>
  <path d="M32 5 L55 14 V30 C55 44 45 53 32 59 C19 53 9 44 9 30 V14 Z" fill="url(#simcity-grad)"/>
  <rect x="25" y="18" width="14" height="26" rx="3" fill="none" stroke="#ffffff" stroke-width="4"/>
  <line x1="29.5" y1="39.5" x2="34.5" y2="39.5" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>
</svg>
`;

/** Le logo, teinté avec la couleur du site si elle est définie. */
export function logoTeinte(couleur: string | null | undefined): string {
  const c = couleurValide(couleur);
  if (!c) return LOGO_SVG;
  return LOGO_SVG.replace("#6366f1", c).replace("#3b82f6", melangerCouleur(c, 0.3));
}
