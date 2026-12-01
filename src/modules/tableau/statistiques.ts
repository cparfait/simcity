/** Statistiques (port de ?page=stats) : chiffres-clés et graphiques Chart.js. */
import { phoneCanon } from "@/lib/format";
import type { Graphique } from "@/modules/tableau/server";
import { prisma } from "@/server/db";

const entier = (v: unknown) => Number(v ?? 0);

const STATUTS_MATERIEL: Record<string, string> = {
  Deployed: "Déployé",
  Stock: "En stock",
  Repair: "Réparation",
  HS: "HS / Rebut",
  Lost: "Perdu / Volé",
};
const STATUTS_DEMANDE: Record<string, string> = {
  a_qualifier: "À qualifier",
  en_validation: "En validation",
  validee: "Validée",
  livree: "Livrée",
  refusee: "Refusée",
  annulee: "Annulée",
};
const MOIS = [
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

/** « 2026-03 » → « mars 26 ». */
export function moisCourt(mk: string): string {
  const [a, m] = mk.split("-");
  return `${MOIS[Number(m) - 1] ?? "?"} ${(a ?? "").slice(2)}`;
}

/** Clé AAAA-MM décalée de `n` mois. */
export function decalerMois(mk: string, n: number): string {
  const [a, m] = mk.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

type KC = { k: string | null; c: bigint };
const kc = (rows: KC[], libelle: (k: string) => string = (k) => k) => ({
  labels: rows.map((r) => libelle(r.k ?? "")),
  data: rows.map((r) => entier(r.c)),
});

function barres(
  labels: string[],
  data: number[],
  label: string,
  couleur: string,
  extra: Partial<Graphique> = {},
): Graphique {
  return { type: "bar", labels, datasets: [{ label, data, backgroundColor: couleur }], ...extra };
}
function anneau(labels: string[], data: number[], extra: Partial<Graphique> = {}): Graphique {
  return { type: "doughnut", labels, datasets: [{ data }], ...extra };
}

/** Motif d'archivage d'un matériel, lu dans son journal. */
export function motifArchivage(desc: string): string {
  const m = /Motif\s*:\s*([^—-]+)/u.exec(desc)?.[1]?.trim();
  if (m) return m;
  const auto = /archivé automatiquement.*\(([^)]+)\)/u.exec(desc)?.[1]?.trim();
  return auto ? `${auto} (via ligne)` : "";
}

/** Tranche d'âge d'un matériel d'après sa date d'achat. */
export function trancheAge(achat: Date | null, maintenant = new Date()): string {
  if (!achat) return "Sans date";
  const ans = (maintenant.getTime() - achat.getTime()) / 31_557_600_000;
  if (ans < 1) return "< 1 an";
  if (ans < 2) return "1–2 ans";
  if (ans < 3) return "2–3 ans";
  if (ans < 4) return "3–4 ans";
  return "> 4 ans";
}

export async function statistiques() {
  const [
    materielsActifs,
    deployes,
    lignesActives,
    agents,
    demandesTotal,
    demandesOuvertes,
    marques,
    statutsMat,
    operateurs,
    forfaits,
    esim,
    simPhysiques,
    byod,
    services,
    demandesMois,
    demandesStatut,
    demandesType,
    demandesMotif,
    validees,
    refusees,
    delai,
    archivages,
    achats,
    motifsSim,
  ] = await Promise.all([
    prisma.device.count({ where: { archived: false } }),
    prisma.device.count({ where: { archived: false, status: "Deployed" } }),
    prisma.mobileLine.count({ where: { archived: false, status: "Active" } }),
    prisma.agent.count({ where: { archived: false } }),
    prisma.request.count(),
    prisma.request.count({
      where: { status: { in: ["a_qualifier", "en_validation", "validee"] } },
    }),
    prisma.$queryRaw<KC[]>`SELECT COALESCE(m.brand, '(sans modèle)') AS k, COUNT(d.id) AS c
      FROM devices d LEFT JOIN models m ON d.model_id = m.id WHERE d.archived = false
      GROUP BY 1 ORDER BY c DESC`,
    prisma.$queryRaw<KC[]>`SELECT status AS k, COUNT(*) AS c FROM devices WHERE archived = false
      GROUP BY status ORDER BY c DESC`,
    prisma.$queryRaw<KC[]>`SELECT COALESCE(o.name, 'Sans opérateur') AS k, COUNT(l.id) AS c
      FROM mobile_lines l LEFT JOIN plan_types p ON l.plan_id = p.id
      LEFT JOIN operators o ON p.operator_id = o.id
      WHERE l.archived = false AND l.sim_vierge = false GROUP BY 1 ORDER BY c DESC`,
    prisma.$queryRaw<KC[]>`SELECT COALESCE(p.name, 'Sans forfait') AS k, COUNT(l.id) AS c
      FROM mobile_lines l LEFT JOIN plan_types p ON l.plan_id = p.id
      WHERE l.archived = false AND l.sim_vierge = false GROUP BY 1 ORDER BY c DESC LIMIT 8`,
    prisma.mobileLine.count({ where: { archived: false, esim: true, simVierge: false } }),
    prisma.mobileLine.count({ where: { archived: false, esim: false, simVierge: false } }),
    prisma.mobileLine.count({ where: { archived: false, personalDevice: true } }),
    // Service d'une ligne : le sien, à défaut celui de l'agent.
    prisma.$queryRaw<{ k: string; lignes: bigint; mats: bigint }[]>`
      SELECT * FROM (
        SELECT s.name AS k,
          (SELECT COUNT(*) FROM mobile_lines l LEFT JOIN agents ag ON l.agent_id = ag.id
             WHERE COALESCE(l.service_id, ag.service_id) = s.id AND l.archived = false) AS lignes,
          (SELECT COUNT(*) FROM devices d WHERE d.service_id = s.id AND d.archived = false) AS mats
        FROM services s) t
      WHERE lignes + mats > 0 ORDER BY lignes + mats DESC LIMIT 10`,
    prisma.$queryRaw<KC[]>`SELECT to_char(created_at AT TIME ZONE 'Europe/Paris', 'YYYY-MM') AS k,
      COUNT(*) AS c FROM requests
      WHERE created_at >= date_trunc('month', now()) - interval '11 months' GROUP BY 1`,
    prisma.$queryRaw<KC[]>`SELECT status AS k, COUNT(*) AS c FROM requests GROUP BY status`,
    prisma.$queryRaw<KC[]>`SELECT type AS k, COUNT(*) AS c FROM requests GROUP BY type`,
    prisma.$queryRaw<KC[]>`SELECT replace_motif AS k, COUNT(*) AS c FROM requests
      WHERE replace_device = true AND COALESCE(replace_motif, '') <> ''
      GROUP BY replace_motif ORDER BY c DESC`,
    prisma.request.count({ where: { status: { in: ["validee", "livree"] } } }),
    prisma.request.count({ where: { status: "refusee" } }),
    prisma.$queryRaw<{ j: number | null }[]>`
      SELECT ROUND(AVG(EXTRACT(EPOCH FROM closed_at - launched_at) / 86400)::numeric, 1)::float AS j
      FROM requests WHERE status IN ('validee', 'livree')
        AND launched_at IS NOT NULL AND closed_at IS NOT NULL`,
    prisma.$queryRaw<{ entity_id: number; action_desc: string }[]>`
      SELECT h.entity_id, h.action_desc FROM history_logs h
      JOIN devices d ON d.id = h.entity_id AND d.archived = true
      WHERE h.entity_type = 'device'
        AND (h.action_desc LIKE '%Motif :%' OR h.action_desc LIKE '%archivé automatiquement%')
      ORDER BY h.id`,
    prisma.device.findMany({ where: { archived: false }, select: { purchaseDate: true } }),
    prisma.$queryRaw<KC[]>`SELECT COALESCE(NULLIF(reason, ''), 'Non précisé') AS k, COUNT(*) AS c
      FROM sim_history GROUP BY 1 ORDER BY c DESC LIMIT 8`,
  ]);

  // Demandes : 12 mois calendaires pleins, mois vides compris.
  const maintenant = new Date();
  const moisCourant = new Intl.DateTimeFormat("fr-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
  }).format(maintenant);
  const parMois = new Map(demandesMois.map((r) => [r.k, entier(r.c)]));
  const axeDemandes = Array.from({ length: 12 }, (_, i) => decalerMois(moisCourant, i - 11));
  const dataMois = axeDemandes.map((k) => parMois.get(k) ?? 0);

  // Matériels archivés : motif du DERNIER journal d'archivage de chaque matériel.
  const dernier = new Map<number, string>();
  for (const a of archivages) dernier.set(a.entity_id, a.action_desc);
  const motifs = new Map<string, number>();
  for (const desc of dernier.values()) {
    const m = motifArchivage(desc);
    if (m) motifs.set(m, (motifs.get(m) ?? 0) + 1);
  }
  const motifsTries = [...motifs.entries()].sort((a, b) => b[1] - a[1]);

  const tranches: Record<string, number> = {
    "< 1 an": 0,
    "1–2 ans": 0,
    "2–3 ans": 0,
    "3–4 ans": 0,
    "> 4 ans": 0,
    "Sans date": 0,
  };
  for (const { purchaseDate } of achats) tranches[trancheAge(purchaseDate, maintenant)]++;

  const vers = "/lignes?tab=active&q=";
  const m = kc(marques);
  const sm = kc(statutsMat, (k) => STATUTS_MATERIEL[k] ?? k);
  const op = kc(operateurs);
  const fo = kc(forfaits);
  const ds = kc(demandesStatut, (k) => STATUTS_DEMANDE[k] ?? k);
  const dt = kc(demandesType, (k) => (k === "renouvellement" ? "Renouvellement" : "Attribution"));
  const dm = kc(demandesMotif);
  const si = kc(motifsSim);

  return {
    chiffres: { agents, lignesActives, materielsActifs, deployes, demandesTotal, demandesOuvertes },
    sims: { esim, simPhysiques, byod },
    demandes: { validees, refusees, delai: delai[0]?.j ?? null },
    graphiques: {
      marques: anneau(m.labels, m.data, { lien: "/marques?q=" }),
      statutsMateriel: anneau(sm.labels, sm.data),
      operateurs: barres(op.labels, op.data, "Lignes", "#2563eb", { lien: vers }),
      forfaits: barres(fo.labels, fo.data, "Lignes", "#7c3aed", { horizontal: true, lien: vers }),
      services: {
        type: "bar",
        labels: services.map((s) => s.k),
        datasets: [
          { label: "Lignes", data: services.map((s) => entier(s.lignes)) },
          {
            label: "Matériels",
            data: services.map((s) => entier(s.mats)),
            backgroundColor: "#7c3aed",
          },
        ],
        lien: vers,
      } satisfies Graphique,
      demandesMois: barres(
        dataMois.some(Boolean) ? axeDemandes.map(moisCourt) : [],
        dataMois,
        "Demandes",
        "#d97706",
      ),
      demandesStatut: anneau(ds.labels, ds.data),
      demandesType: anneau(dt.labels, dt.data),
      demandesMotif: barres(dm.labels, dm.data, "Demandes", "#dc2626"),
      archives: barres(
        motifsTries.map(([k]) => k),
        motifsTries.map(([, v]) => v),
        "Matériels",
        "#dc2626",
      ),
      age: barres(
        Object.values(tranches).some(Boolean) ? Object.keys(tranches) : [],
        Object.values(tranches),
        "Matériels",
        "#0891b2",
      ),
      sim: barres(si.labels, si.data, "Changements", "#65a30d", { horizontal: true }),
    },
    facturation: await statsFacturation(),
  };
}

/** Vue panoramique de la facturation : 12 derniers mois facturés (axe continu). */
async function statsFacturation() {
  const mois = await prisma.$queryRaw<{ month_key: string; t: number; hf: number; n: bigint }[]>`
    SELECT month_key, SUM(total_ht)::float AS t, SUM(hf_ht)::float AS hf, COUNT(*) AS n
    FROM invoice_lines GROUP BY month_key ORDER BY month_key DESC LIMIT 12`;
  if (!mois.length) return null;
  mois.reverse();
  const dernier = mois[mois.length - 1];
  const parCle = new Map(mois.map((x) => [x.month_key, x]));
  // Axe continu : un mois sans facture est un trou du tracé, pas un mois escamoté.
  let axe = Array.from({ length: 12 }, (_, i) => decalerMois(dernier.month_key, i - 11));
  while (axe.length && !parCle.has(axe[0])) axe = axe.slice(1);

  // Comptes facturés les 3 mois précédents mais absents du dernier : total partiel.
  const comptes = async (where: object) =>
    new Set(
      (
        await prisma.invoiceLine.findMany({
          where,
          select: { billingAccount: true },
          distinct: ["billingAccount"],
        })
      ).map((r) => r.billingAccount ?? ""),
    );
  const presents = await comptes({ monthKey: dernier.month_key });
  const precedents = await comptes({
    monthKey: { lt: dernier.month_key, gte: decalerMois(dernier.month_key, -3) },
  });
  const manquants = [...precedents].filter((c) => !presents.has(c));

  // Coût par service : rapprochement sur le numéro canonique, lignes actives seulement ;
  // les numéros inconnus du référentiel sont regroupés « (hors SimCity) ».
  const serviceDe = new Map<string, string>();
  for (const l of await prisma.mobileLine.findMany({
    where: { archived: false, phoneNumber: { not: null } },
    select: { phoneNumber: true, service: true, agent: { select: { service: true } } },
  })) {
    const ph = phoneCanon(l.phoneNumber);
    if (ph) serviceDe.set(ph, l.service?.name ?? l.agent?.service?.name ?? "");
  }
  const agg = new Map<string, number>();
  for (const r of await prisma.invoiceLine.groupBy({
    by: ["phoneNumber"],
    where: { monthKey: dernier.month_key },
    _sum: { totalHt: true },
  })) {
    const ph = phoneCanon(r.phoneNumber);
    const svc = serviceDe.has(ph) ? serviceDe.get(ph) || "(sans service)" : "(hors SimCity)";
    agg.set(svc, (agg.get(svc) ?? 0) + Number(r._sum.totalHt ?? 0));
  }
  const top = [...agg.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const arrondi = (v: number) => Math.round(v * 100) / 100;
  const serie = (cle: "t" | "hf") =>
    axe.map((k) => {
      const x = parCle.get(k);
      return x ? arrondi(x[cle]) : null;
    });
  return {
    total: dernier.t,
    horsForfait: dernier.hf,
    moyenne: Number(dernier.n) > 0 ? dernier.t / Number(dernier.n) : 0,
    manquants,
    mensuel: {
      type: "bar",
      labels: axe.map(moisCourt),
      datasets: [
        { label: "Total € HT", data: serie("t"), backgroundColor: "#4f46e5" },
        { label: "Hors-forfait € HT", data: serie("hf"), backgroundColor: "#d97706" },
      ],
    } satisfies Graphique,
    services: {
      type: "bar",
      labels: top.map(([s]) => s),
      datasets: [
        { label: "€ HT", data: top.map(([, t]) => arrondi(t)), backgroundColor: "#0891b2" },
      ],
      horizontal: true,
      lien: "/facturation?tab=conso&svc=",
      liens: {
        "(hors SimCity)": "/facturation?tab=conso&flag=unknown",
        "(sans service)": "/facturation?tab=conso&flag=nosvc",
      },
    } satisfies Graphique,
  };
}
