/**
 * Tableau de bord, recherche globale et graphiques (port de ?page=dashboard,
 * ajax_global_search, ?page=brands et ?page=stats).
 */
import { formatPhone } from "@/lib/format";
import { getSettings } from "@/server/config-store";
import { prisma } from "@/server/db";

/** Spécification d'un graphique, rendue par public/js/graphiques.js (Chart.js). */
export type Graphique = {
  type: "doughnut" | "bar";
  labels: string[];
  datasets: { label?: string; data: (number | null)[]; backgroundColor?: string | string[] }[];
  horizontal?: boolean;
  /** Clic sur une part / barre : préfixe d'URL suivi du libellé encodé. */
  lien?: string;
  /** Liens particuliers par libellé (prioritaires sur `lien`). */
  liens?: Record<string, string>;
};

const entier = (v: unknown) => Number(v ?? 0);

// ── Lignes facturées sans consommation ─────────────────────────────────────

/**
 * Lignes payées sans usage depuis au moins N mois consécutifs jusqu'au dernier mois
 * facturé (même règle que les alertes du module Facturation).
 */
export async function lignesSansConso(mois: number) {
  const dernier = await prisma.invoiceLine.aggregate({ _max: { monthKey: true } });
  const fin = dernier._max.monthKey;
  if (!fin) return { nombre: 0, euros: 0, dernier: null as string | null };
  const lignes = await prisma.invoiceLine.findMany({
    where: { monthKey: { lte: fin } },
    select: {
      phoneNumber: true,
      monthKey: true,
      totalHt: true,
      callsCount: true,
      smsCount: true,
      mmsCount: true,
      dataKo: true,
      intlCount: true,
      surtaxeCount: true,
    },
    orderBy: { monthKey: "asc" },
  });
  const serie = new Map<string, Map<string, (typeof lignes)[number]>>();
  for (const l of lignes) {
    const m = serie.get(l.phoneNumber) ?? new Map();
    m.set(l.monthKey, l);
    serie.set(l.phoneNumber, m);
  }
  let nombre = 0;
  let euros = 0;
  for (const parMois of serie.values()) {
    const actuel = parMois.get(fin);
    if (!actuel) continue;
    let suite = 0;
    for (const mk of [...parMois.keys()].sort().reverse()) {
      const z = parMois.get(mk);
      if (!z) break;
      const conso =
        z.callsCount + z.smsCount + z.mmsCount + Number(z.dataKo) + z.intlCount + z.surtaxeCount;
      if (conso === 0) suite++;
      else break;
    }
    if (suite >= mois) {
      nombre++;
      euros += Number(actuel.totalHt);
    }
  }
  return { nombre, euros, dernier: fin };
}

// ── Tableau de bord ────────────────────────────────────────────────────────

export async function donneesTableau() {
  const cfg = await getSettings();
  const seuilSim = Number.parseInt(cfg.sim_stock_alert ?? "5", 10) || 0;
  const seuilMateriel = Number.parseInt(cfg.device_stock_alert ?? "3", 10) || 0;
  const joursRelance = Math.max(1, Number.parseInt(cfg.request_reminder_days ?? "5", 10) || 5);
  const moisSansConso = Math.max(1, Number.parseInt(cfg.inv_alert_zero_months ?? "2", 10) || 2);

  const [
    agents,
    lignesActives,
    lignesStock,
    materielsDeployes,
    materielsStock,
    suspendues,
    recentes,
    marques,
    services,
    bons,
    demandes,
    sansConso,
  ] = await Promise.all([
    prisma.agent.count({ where: { archived: false } }),
    prisma.mobileLine.count({ where: { archived: false, status: "Active" } }),
    prisma.mobileLine.count({ where: { archived: false, status: "Stock" } }),
    prisma.device.count({ where: { archived: false, status: "Deployed" } }),
    prisma.device.count({ where: { archived: false, status: "Stock" } }),
    prisma.mobileLine.count({ where: { archived: false, status: "Suspended" } }),
    prisma.mobileLine.findMany({
      where: { archived: false },
      include: { agent: true, plan: true },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.$queryRaw<{ k: string; c: bigint }[]>`
      SELECT m.brand AS k, COUNT(d.id) AS c FROM devices d JOIN models m ON d.model_id = m.id
      WHERE d.archived = false GROUP BY m.brand`,
    prisma.$queryRaw<{ k: string | null; c: bigint }[]>`
      SELECT s.name AS k, COUNT(l.id) AS c FROM mobile_lines l JOIN services s ON l.service_id = s.id
      WHERE l.archived = false GROUP BY s.name ORDER BY c DESC LIMIT 5`,
    prisma.bon.findMany({
      where: { status: "pending" },
      include: { agent: true },
      orderBy: [{ expiresAt: "asc" }, { createdAt: "asc" }],
      take: 12,
    }),
    prisma.request.findMany({
      where: { status: { in: ["a_qualifier", "en_validation", "validee"] } },
      include: { steps: true },
      orderBy: { createdAt: "asc" },
    }),
    lignesSansConso(moisSansConso).catch(() => ({ nombre: 0, euros: 0, dernier: null })),
  ]);

  const maintenant = Date.now();
  const bonsExpires = bons.filter((b) => b.expiresAt && b.expiresAt.getTime() < maintenant).length;
  const bonsBientot = bons.filter(
    (b) =>
      b.expiresAt &&
      b.expiresAt.getTime() >= maintenant &&
      b.expiresAt.getTime() < maintenant + 7 * 86_400_000,
  ).length;

  const ordre = ["a_qualifier", "validee", "en_validation"];
  const limiteRelance = maintenant - joursRelance * 86_400_000;
  const demandesEnCours = demandes
    .sort((a, b) => ordre.indexOf(a.status) - ordre.indexOf(b.status))
    .slice(0, 12)
    .map((r) => {
      const courante = r.steps.find((s) => s.ordre === r.currentStep);
      const contact = courante ? (courante.remindedAt ?? courante.notifiedAt) : null;
      return {
        ...r,
        nbEtapes: r.steps.length,
        libelleEtape: courante?.label ?? "",
        auRalenti:
          r.status === "en_validation" && Boolean(contact && contact.getTime() < limiteRelance),
      };
    });
  const compte = (s: string) => demandes.filter((r) => r.status === s).length;

  return {
    agents,
    lignesActives,
    lignesStock,
    materielsDeployes,
    materielsStock,
    seuilSim,
    seuilMateriel,
    suspendues,
    sansConso,
    moisSansConso,
    bons,
    bonsExpires,
    bonsBientot,
    demandes: demandesEnCours,
    aQualifier: compte("a_qualifier"),
    validees: compte("validee"),
    auRalenti: demandesEnCours.filter((r) => r.auRalenti).length,
    joursRelance,
    recentes,
    graphMarques: {
      type: "doughnut",
      labels: marques.map((m) => m.k ?? ""),
      datasets: [
        {
          data: marques.map((m) => entier(m.c)),
          backgroundColor: ["#4f46e5", "#2563eb", "#7c3aed", "#d97706", "#059669", "#dc2626"],
        },
      ],
      lien: "/marques?q=",
    } satisfies Graphique,
    graphServices: {
      type: "bar",
      labels: services.map((s) => s.k || "Non assigné"),
      datasets: [{ label: "Nombre de lignes", data: services.map((s) => entier(s.c)) }],
      lien: "/lignes?tab=active&q=",
    } satisfies Graphique,
  };
}

// ── Recherche globale ──────────────────────────────────────────────────────

export type Resultat = {
  type: "Ligne" | "Matériel" | "Agent";
  title: string;
  subtitle: string;
  link: string;
};

const ci = (v: string) => ({ contains: v, mode: "insensitive" as const });

function ongletLigne(l: { archived: boolean; status: string | null }): string {
  if (l.archived) return "archive";
  if (l.status === "Stock") return "stock";
  if (l.status === "Suspended") return "suspended";
  return "active";
}
const nom = (a: { firstName: string | null; lastName: string | null } | null) =>
  a ? `${a.firstName ?? ""} ${a.lastName ?? ""}`.trim() : "";

/** Condition « agent correspondant » : un mot, ou « Prénom Nom » dans les deux ordres. */
function filtreAgent(q: string) {
  const mots = q.split(/\s+/).filter(Boolean).slice(0, 2);
  if (mots.length < 2) return { OR: [{ firstName: ci(q) }, { lastName: ci(q) }] };
  const [a, b] = mots;
  return {
    OR: [
      { AND: [{ firstName: ci(a) }, { lastName: ci(b) }] },
      { AND: [{ firstName: ci(b) }, { lastName: ci(a) }] },
    ],
  };
}

/**
 * Recherche globale : lignes (numéro, ICCID, agent), matériels (IMEI, n° de série,
 * modèle, agent), et ceux qu'un journal relie à la personne cherchée (ex-titulaire),
 * puis les agents.
 */
export async function rechercheGlobale(brute: string): Promise<Resultat[]> {
  const q = brute.trim().slice(0, 100);
  if (q.length < 2) return [];
  const compact = q.replace(/\s+/g, "");
  const mots = q.split(/\s+/).filter(Boolean);
  const out: Resultat[] = [];
  const vusLignes = new Set<number>();
  const vusMateriels = new Set<number>();
  const agentsCibles = await prisma.agent.findMany({
    where: filtreAgent(q),
    select: { id: true },
    take: 50,
  });
  const idsAgents = agentsCibles.map((a) => a.id);
  // Journal : description contenant la requête (ou tous ses mots), ou agent concerné.
  const filtreJournal = {
    OR: [
      { actionDesc: ci(q) },
      ...(mots.length > 1 ? [{ AND: mots.map((m) => ({ actionDesc: ci(m) })) }] : []),
      ...(idsAgents.length ? [{ agentId: { in: idsAgents } }] : []),
    ],
  };

  const lignes = await prisma.mobileLine.findMany({
    where: {
      OR: [
        { phoneNumber: ci(compact) },
        { iccid: ci(compact) },
        ...(idsAgents.length ? [{ agentId: { in: idsAgents } }] : []),
      ],
    },
    include: { agent: true },
    take: 5,
  });
  for (const l of lignes) {
    vusLignes.add(l.id);
    out.push({
      type: "Ligne",
      title: (l.phoneNumber ? formatPhone(l.phoneNumber) : "SIM Vierge") + (l.archived ? " 🗄️" : ""),
      subtitle: `Agent : ${nom(l.agent)} | ICCID : ${l.iccid || "-"}`,
      link: `/lignes?tab=${ongletLigne(l)}&q=${encodeURIComponent(l.phoneNumber || l.iccid || "")}`,
    });
  }
  const viaJournalLignes = await prisma.historyLog.findMany({
    where: { entityType: "line", ...filtreJournal },
    select: { entityId: true },
    distinct: ["entityId"],
    take: 15,
  });
  const autresLignes = viaJournalLignes
    .map((h) => h.entityId)
    .filter((id): id is number => id !== null && !vusLignes.has(id));
  for (const l of await prisma.mobileLine.findMany({
    where: { id: { in: autresLignes } },
    include: { agent: true },
  })) {
    out.push({
      type: "Ligne",
      title: (l.phoneNumber ? formatPhone(l.phoneNumber) : "SIM Vierge") + (l.archived ? " 🗄️" : ""),
      subtitle: `📋 Trouvé via historique — Agent actuel : ${nom(l.agent) || "Aucun"}`,
      link: `/lignes?tab=${ongletLigne(l)}&q=${encodeURIComponent(l.phoneNumber || l.iccid || "")}`,
    });
  }

  const materiels = await prisma.device.findMany({
    where: {
      OR: [
        { imei: ci(compact) },
        { serialNumber: ci(compact) },
        { model: { OR: [{ name: ci(q) }, { brand: ci(q) }] } },
        ...(idsAgents.length ? [{ agentId: { in: idsAgents } }] : []),
      ],
    },
    include: { model: true, agent: true },
    take: 5,
  });
  const titreMateriel = (d: (typeof materiels)[number]) =>
    `${d.model?.brand ?? ""} ${d.model?.name ?? ""}`.trim() + (d.archived ? " 🗄️" : "");
  for (const d of materiels) {
    vusMateriels.add(d.id);
    out.push({
      type: "Matériel",
      title: titreMateriel(d),
      subtitle: `IMEI : ${d.imei || "-"} | Agent : ${nom(d.agent) || "Aucun"}`,
      link: `/materiels?tab=${d.archived ? "archive" : "active"}&q=${encodeURIComponent(d.imei ?? "")}`,
    });
  }
  const viaJournalMateriels = await prisma.historyLog.findMany({
    where: { entityType: "device", ...filtreJournal },
    select: { entityId: true },
    distinct: ["entityId"],
    take: 15,
  });
  const autresMateriels = viaJournalMateriels
    .map((h) => h.entityId)
    .filter((id): id is number => id !== null && !vusMateriels.has(id));
  for (const d of await prisma.device.findMany({
    where: { id: { in: autresMateriels } },
    include: { model: true, agent: true },
  })) {
    out.push({
      type: "Matériel",
      title: titreMateriel(d),
      subtitle: `📋 Trouvé via historique — IMEI : ${d.imei || "-"} | Agent actuel : ${nom(d.agent) || "Aucun"}`,
      link: `/materiels?tab=${d.archived ? "archive" : "active"}&q=${encodeURIComponent(d.imei ?? "")}`,
    });
  }

  for (const a of await prisma.agent.findMany({
    where: filtreAgent(q),
    include: { service: true },
    take: 5,
  })) {
    const complet = nom(a);
    out.push({
      type: "Agent",
      title: complet + (a.archived ? " 🗄️ Parti" : ""),
      subtitle: a.service?.name ?? "Aucun service",
      link: `/utilisateurs${a.archived ? "?arch=1&" : "?"}q=${encodeURIComponent(complet)}`,
    });
  }
  return out;
}

// ── Parc par marque ────────────────────────────────────────────────────────

export async function parcParMarque() {
  const lignes = await prisma.$queryRaw<
    {
      brand: string;
      model: string;
      category: string;
      total: bigint;
      deployed: bigint;
      stock: bigint;
      repair: bigint;
    }[]
  >`
    SELECT COALESCE(m.brand, '(sans modèle)') AS brand, COALESCE(m.name, '—') AS model,
      COALESCE(m.category, '') AS category, COUNT(*) AS total,
      COUNT(*) FILTER (WHERE d.status = 'Deployed') AS deployed,
      COUNT(*) FILTER (WHERE d.status = 'Stock') AS stock,
      COUNT(*) FILTER (WHERE d.status = 'Repair') AS repair
    FROM devices d LEFT JOIN models m ON d.model_id = m.id
    WHERE d.archived = false
    GROUP BY 1, 2, 3
    ORDER BY 1, 4 DESC, 2`;
  type Modele = {
    modele: string;
    categorie: string;
    total: number;
    deployes: number;
    stock: number;
    reparation: number;
  };
  const parMarque = new Map<string, Modele[]>();
  for (const r of lignes) {
    const liste = parMarque.get(r.brand) ?? [];
    liste.push({
      modele: r.model,
      categorie: r.category,
      total: entier(r.total),
      deployes: entier(r.deployed),
      stock: entier(r.stock),
      reparation: entier(r.repair),
    });
    parMarque.set(r.brand, liste);
  }
  const somme = (l: Modele[], k: keyof Omit<Modele, "modele" | "categorie">) =>
    l.reduce((s, m) => s + m[k], 0);
  const marques = [...parMarque.entries()]
    .map(([marque, modeles]) => ({
      marque,
      modeles,
      total: somme(modeles, "total"),
      deployes: somme(modeles, "deployes"),
      stock: somme(modeles, "stock"),
      reparation: somme(modeles, "reparation"),
    }))
    .sort((a, b) => b.total - a.total);
  return {
    marques,
    nbModeles: lignes.length,
    total: marques.reduce((s, m) => s + m.total, 0),
    deployes: marques.reduce((s, m) => s + m.deployes, 0),
    stock: marques.reduce((s, m) => s + m.stock, 0),
    reparation: marques.reduce((s, m) => s + m.reparation, 0),
  };
}
