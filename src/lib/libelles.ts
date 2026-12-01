/** Libellés de statut (port de statusBadge). */

const STATUTS: Record<string, [string, string]> = {
  Stock: ["En Stock / Dispo", "badge-success"],
  Deployed: ["Déployé / Actif", "badge-info"],
  Repair: ["Réparation", "badge-warning"],
  HS: ["Casse / Rebus", "badge-danger"],
  Lost: ["Perdu / Volé", "badge-danger"],
  Active: ["Active", "badge-success"],
  Suspended: ["Suspendue", "badge-warning"],
  Resiliated: ["Résiliée", "badge-danger"],
};

/** [libellé, classe du badge] ; un statut inconnu garde sa valeur brute. */
export function statut(s: string | null | undefined): [string, string] {
  const v = s ?? "";
  return STATUTS[v] ?? [v, "badge-muted"];
}

/** Date et heure à la française (« 30/11/2026 14:05 »), heure de Paris. */
export function dateHeure(d: Date): string {
  return d.toLocaleString("fr-FR", {
    timeZone: "Europe/Paris",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Date seule au format AAAA-MM-JJ (champ <input type="date">), ou "". */
export function dateIso(d: Date | null | undefined): string {
  return d ? d.toISOString().slice(0, 10) : "";
}
