/** Formats du module Facturation (durées « 1h23 », data « 2,4 Go », montants, mois). */

export function duree(sec: number): string {
  if (sec <= 0) return "—";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h > 0 ? `${h}h${String(m).padStart(2, "0")}` : `${Math.max(1, m)}min`;
}

const nombre = (v: number, d: number) =>
  v
    .toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d })
    .replace(/ /g, " ");

export function data(ko: number): string {
  if (ko <= 0) return "—";
  if (ko >= 1048576) return `${nombre(ko / 1048576, 1)} Go`;
  return `${nombre(ko / 1024, 0)} Mo`;
}

export function eur(v: number | string | { toString(): string } | null | undefined): string {
  return `${nombre(Number(v ?? 0), 2)} €`;
}

export function entier(v: number): string {
  return nombre(v, 0);
}

export function pct(v: number, d = 2): string {
  return nombre(v, d);
}

const NOMS = [
  "janv.",
  "févr.",
  "mars",
  "avr.",
  "mai",
  "juin",
  "juil.",
  "août",
  "sept.",
  "oct.",
  "nov.",
  "déc.",
];

/** « 2026-03 » → « mars 2026 ». */
export function mois(mk: string | null | undefined): string {
  if (!mk) return "—";
  const [a, m] = mk.split("-");
  return `${NOMS[Number(m) - 1] ?? "?"} ${a}`;
}

/** Mois suivant / précédent d'une clé AAAA-MM. */
export function decaler(mk: string, n: number): string {
  const [a, m] = mk.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Date JJ/MM/AAAA (date seule, sans fuseau). */
export function jour(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const s = typeof d === "string" ? d : d.toISOString();
  const [a, m, j] = s.slice(0, 10).split("-");
  return `${j}/${m}/${a}`;
}

/** Durée écoulée depuis une date, en clair (« 1 an et 4 mois »). */
export function dureeDepuis(ymd: string, aujourdhui = new Date()): string {
  const [a, m, j] = ymd.split("-").map(Number);
  if (!a) return "";
  let annees = aujourdhui.getFullYear() - a;
  let moisN = aujourdhui.getMonth() + 1 - m;
  let jours = aujourdhui.getDate() - j;
  if (jours < 0) {
    moisN--;
    jours += new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), 0).getDate();
  }
  if (moisN < 0) {
    annees--;
    moisN += 12;
  }
  if (annees < 0) return "";
  if (annees === 0 && moisN === 0) return jours <= 1 ? "aujourd'hui" : `${jours} jours`;
  const out: string[] = [];
  if (annees) out.push(`${annees} an${annees > 1 ? "s" : ""}`);
  if (moisN) out.push(`${moisN} mois`);
  return out.join(" et ");
}
