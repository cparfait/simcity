/**
 * Lecture des champs de formulaire (port des helpers S / NV / IV / RAWPASS d'index.php).
 */

/** Retire les balises, comme strip_tags() de PHP. */
export function sansBalises(s: string): string {
  return s.replace(/<[^>]*>?/g, "");
}

function brut(form: FormData, cle: string): string {
  const v = form.get(cle);
  return typeof v === "string" ? v : "";
}

/** S() : texte nettoyé (sans balises, sans espaces aux bords), "" par défaut. */
export function texte(form: FormData, cle: string): string {
  return sansBalises(brut(form, cle)).trim();
}

/** NV() : texte nettoyé, ou null s'il est vide. */
export function texteOuNull(form: FormData, cle: string): string | null {
  const v = texte(form, cle);
  return v === "" ? null : v;
}

/** IV() : entier strictement positif, ou null. */
export function entierOuNull(form: FormData, cle: string): number | null {
  const n = Number.parseInt(brut(form, cle), 10);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** RAWPASS() : un mot de passe ne passe JAMAIS par le nettoyage (un « < » l'amputerait). */
export function motDePasse(form: FormData, cle = "password"): string {
  return brut(form, cle);
}

/** Case cochée (valeur « 1 », « on »…). */
export function coche(form: FormData, cle: string): boolean {
  const v = brut(form, cle);
  return v !== "" && v !== "0";
}

/**
 * Adresse d'un site saisi à la main : seuls http:// et https:// sont acceptés (un
 * « javascript: » deviendrait un XSS stocké dans un href) ; sans schéma, https://
 * est ajouté. Retourne [adresse ou null, refusée ?].
 */
export function adresseWeb(v: string | null): [string | null, boolean] {
  const t = (v ?? "").trim();
  if (t === "") return [null, false];
  if (/^https?:\/\//i.test(t)) return [t, false];
  if (/^[a-z][a-z0-9+.-]*:/i.test(t)) return [null, true];
  return [`https://${t}`, false];
}
