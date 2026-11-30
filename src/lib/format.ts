/**
 * Normalisation des noms, e-mails et numéros (port de lib_format.php).
 * Appliquée à l'écriture : fiches, comptes, provisionnement AD, imports.
 */

/** Nom de famille : tout en MAJUSCULES (« martin-dupont » → « MARTIN-DUPONT »). */
export function fmtLastName(s: string | null | undefined): string | null {
  const t = String(s ?? "").trim();
  return t === "" ? null : t.toLocaleUpperCase("fr-FR");
}

/**
 * Prénom : première lettre de chaque partie en majuscule, le reste en minuscules,
 * composés à tiret, espace ou apostrophe compris (« jean-pierre » → « Jean-Pierre »).
 */
export function fmtFirstName(s: string | null | undefined): string | null {
  const t = String(s ?? "").trim();
  if (t === "") return null;
  return t
    .toLocaleLowerCase("fr-FR")
    .replace(
      /(^|[\s\-'’])(\p{L})/gu,
      (_m, sep: string, l: string) => sep + l.toLocaleUpperCase("fr-FR"),
    );
}

/** E-mail : entièrement en minuscules. */
export function fmtEmail(s: string | null | undefined): string | null {
  const t = String(s ?? "").trim();
  return t === "" ? null : t.toLocaleLowerCase("fr-FR");
}

/**
 * Numéro de ligne canonique : chiffres seuls, préfixe 33 ramené à 0
 * (« +33 6 12 34 56 78 » → « 0612345678 »). Règle unique de tout rapprochement
 * entre le référentiel et une source externe (factures, état de parc, CSV).
 */
export function phoneCanon(s: string | null | undefined): string {
  let d = String(s ?? "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("33")) d = `0${d.slice(2)}`;
  return d;
}

/** Affichage d'un numéro : chiffres seuls, par paires (« 06.12.34.56.78 » → « 06 12 34 56 78 »). */
export function formatPhone(s: string | null | undefined): string {
  const d = String(s ?? "").replace(/\D/g, "");
  return d.match(/.{1,2}/g)?.join(" ") ?? "";
}
