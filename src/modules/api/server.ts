/** API chatIA — lectures en base, réglages et compteurs (port de api_lib.php, côté base). */
import { phoneCanon } from "@/lib/format";
import {
  AGENTS_MAX,
  type Critere,
  LIGNES_MAX,
  mots,
  RESSOURCES,
  type Ressource,
  statutLibelle,
  txt,
  VERSION_API,
  vueBon,
  vueLigne,
  vueTerminal,
} from "@/modules/api/lib";
import { getSettings, setSetting } from "@/server/config-store";
import { prisma } from "@/server/db";

export type ReglagesApi = {
  enabled: boolean;
  keyHash: string;
  keyHint: string;
  keyDate: string;
  keyBy: string;
  rate: number;
  ipAllow: string;
  identifiers: boolean;
  lastCall: string;
};

export async function reglagesApi(): Promise<ReglagesApi> {
  const c = await getSettings();
  return {
    enabled: c.api_chatia_enabled === "1",
    keyHash: (c.api_chatia_key_hash ?? "").trim().toLowerCase(),
    keyHint: c.api_chatia_key_hint ?? "",
    keyDate: c.api_chatia_key_date ?? "",
    keyBy: c.api_chatia_key_by ?? "",
    rate: Math.max(1, Math.min(1000, Number.parseInt(c.api_chatia_rate ?? "", 10) || 120)),
    ipAllow: c.api_chatia_ip_allow ?? "",
    identifiers: c.api_chatia_identifiers !== "0",
    lastCall: c.api_chatia_last_call ?? "",
  };
}

export const ecrireReglage = (k: string, v: string) => setSetting(k, v);

// ── Limite de débit (seaux propres à l'API) ───────────────────────────────

export async function compter(seau: string, ip: string, minutes: number): Promise<number> {
  try {
    return await prisma.rateLimit.count({
      where: { bucket: seau, ip, hitAt: { gt: new Date(Date.now() - minutes * 60_000) } },
    });
  } catch {
    return 0;
  }
}

export async function marquer(seau: string, ip: string): Promise<void> {
  try {
    await prisma.rateLimit.create({ data: { bucket: seau, ip } });
    if (Math.random() < 0.02) {
      await prisma.rateLimit.deleteMany({
        where: { hitAt: { lt: new Date(Date.now() - 86_400_000) } },
      });
    }
  } catch {
    // un compteur indisponible ne casse pas l'API
  }
}

/** Appels acceptés et refusés sur 24 h (affichés dans les paramètres). */
export async function usage(): Promise<{ acceptes: number; refuses: number }> {
  const depuis = new Date(Date.now() - 86_400_000);
  const [acceptes, refuses] = await Promise.all([
    prisma.rateLimit.count({ where: { bucket: "api_chatia", hitAt: { gt: depuis } } }),
    prisma.rateLimit.count({ where: { bucket: "api_chatia_refus", hitAt: { gt: depuis } } }),
  ]);
  return { acceptes, refuses };
}

// ── Lectures (colonnes sélectionnées une à une : jamais PIN, PUK, RIO, EID…) ──

const TERMINAL = {
  select: {
    id: true,
    imei: true,
    serialNumber: true,
    inventoryLabel: true,
    status: true,
    mdm: true,
    archived: true,
    model: { select: { brand: true, name: true, category: true } },
  },
} as const;

const LIGNE = {
  id: true,
  phoneNumber: true,
  iccid: true,
  status: true,
  archived: true,
  esim: true,
  simVierge: true,
  personalDevice: true,
  activationDate: true,
  service: { select: { name: true } },
  agent: { select: { firstName: true, lastName: true, service: { select: { name: true } } } },
  plan: { select: { name: true, dataLimit: true, operator: { select: { name: true } } } },
  billing: { select: { accountNumber: true, name: true } },
  device: TERMINAL,
} as const;

const contient = (m: string) => ({ contains: m, mode: "insensitive" as const });
const nomContient = (m: string) => ({
  OR: [{ firstName: contient(m) }, { lastName: contient(m) }],
});

async function lignes(c: Critere, ids: boolean) {
  let where: object;
  if (c.numero) {
    // Comparaison sur le numéro canonique : quelques candidats par les derniers chiffres.
    const candidats = await prisma.mobileLine.findMany({
      where: { phoneNumber: { contains: c.numero.slice(-8) } },
      select: { id: true, phoneNumber: true },
    });
    where = {
      id: { in: candidats.filter((l) => phoneCanon(l.phoneNumber) === c.numero).map((l) => l.id) },
    };
  } else if (c.agent) {
    const m = mots(c.agent);
    if (!m.length) return { lignes: [], tronque: false }; // « M. » seul : jamais tout le parc
    where = { archived: false, agent: { AND: m.map(nomContient) } };
  } else if (c.service) {
    where = {
      archived: false,
      OR: [
        { service: { name: contient(c.service) } },
        { serviceId: null, agent: { service: { name: contient(c.service) } } },
      ],
    };
  } else return { lignes: [], tronque: false };
  const rows = await prisma.mobileLine.findMany({
    where,
    select: LIGNE,
    orderBy: [
      { archived: "asc" },
      { agent: { lastName: "asc" } },
      { agent: { firstName: "asc" } },
      { phoneNumber: "asc" },
    ],
    take: LIGNES_MAX + 1,
  });
  return {
    lignes: rows.slice(0, LIGNES_MAX).map((r) => vueLigne(r, ids)),
    tronque: rows.length > LIGNES_MAX,
  };
}

async function agents(nom: string, ids: boolean) {
  const m = mots(nom);
  if (!m.length) return [];
  const liste = await prisma.agent.findMany({
    where: { AND: m.map(nomContient) },
    include: { service: true },
    orderBy: [{ archived: "asc" }, { lastName: "asc" }, { firstName: "asc" }],
    take: AGENTS_MAX,
  });
  return Promise.all(
    liste.map(async (a) => {
      const [ls, ds, bs] = await Promise.all([
        prisma.mobileLine.findMany({
          where: { agentId: a.id, archived: false },
          select: LIGNE,
          orderBy: { phoneNumber: "asc" },
        }),
        // Même périmètre que la dotation d'un bon : attribués à l'agent ou portés par ses lignes.
        prisma.device.findMany({
          where: {
            archived: false,
            OR: [{ agentId: a.id }, { lines: { some: { agentId: a.id, archived: false } } }],
          },
          ...TERMINAL,
          orderBy: { id: "asc" },
        }),
        prisma.bon.findMany({
          where: { agentId: a.id },
          select: {
            numero: true,
            type: true,
            status: true,
            expiresAt: true,
            createdAt: true,
            signedAt: true,
          },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 10,
        }),
      ]);
      return {
        nom: txt(a.lastName),
        prenom: txt(a.firstName),
        service: txt(a.service?.name),
        fonction: txt(a.fonction),
        archive: a.archived,
        lignes: ls.map((l) => vueLigne(l, ids)),
        terminaux: ds.map((d) => vueTerminal(d, ids)),
        bons: bs.map((b) => vueBon(b)),
      };
    }),
  );
}

type KN = { k: string | null; n: bigint };
const n = (v: unknown) => Number(v ?? 0);

async function stock() {
  const [parModele, parForfait, cfg] = await Promise.all([
    prisma.$queryRaw<{ marque: string; modele: string; categorie: string; nombre: bigint }[]>`
      SELECT COALESCE(m.brand,'') marque, COALESCE(m.name,'') modele, COALESCE(m.category,'') categorie, COUNT(*) nombre
      FROM devices d LEFT JOIN models m ON m.id = d.model_id
      WHERE d.archived = false AND d.status = 'Stock'
      GROUP BY 1, 2, 3 ORDER BY nombre DESC, marque, modele`,
    prisma.$queryRaw<
      { operateur: string; forfait: string; nombre: bigint; vierges: bigint; esim: bigint }[]
    >`
      SELECT COALESCE(o.name,'') operateur, COALESCE(p.name,'') forfait, COUNT(*) nombre,
        COUNT(*) FILTER (WHERE l.sim_vierge) vierges, COUNT(*) FILTER (WHERE l.esim) esim
      FROM mobile_lines l LEFT JOIN plan_types p ON p.id = l.plan_id LEFT JOIN operators o ON o.id = p.operator_id
      WHERE l.archived = false AND l.status = 'Stock'
      GROUP BY 1, 2 ORDER BY nombre DESC, operateur, forfait`,
    getSettings(),
  ]);
  const nbT = parModele.reduce((s, r) => s + n(r.nombre), 0);
  const nbS = parForfait.reduce((s, r) => s + n(r.nombre), 0);
  const seuilT = Number.parseInt(cfg.device_stock_alert ?? "", 10) || 3;
  const seuilS = Number.parseInt(cfg.sim_stock_alert ?? "", 10) || 5;
  return {
    terminaux: {
      total: nbT,
      seuil_alerte: seuilT,
      sous_le_seuil: nbT <= seuilT,
      par_modele: parModele.map((r) => ({
        marque: txt(r.marque),
        modele: txt(r.modele),
        categorie: txt(r.categorie),
        nombre: n(r.nombre),
      })),
    },
    sim: {
      total: nbS,
      seuil_alerte: seuilS,
      sous_le_seuil: nbS <= seuilS,
      vierges: parForfait.reduce((s, r) => s + n(r.vierges), 0),
      esim: parForfait.reduce((s, r) => s + n(r.esim), 0),
      par_forfait: parForfait.map((r) => ({
        operateur: txt(r.operateur),
        forfait: txt(r.forfait),
        nombre: n(r.nombre),
      })),
    },
  };
}

async function synthese() {
  const statuts = (rows: KN[]) =>
    rows.map((r) => ({ statut: r.k, libelle: statutLibelle(r.k), nombre: n(r.n) }));
  const comptes = (rows: KN[], cle: string) =>
    rows.map((r) => ({ [cle]: txt(r.k) ?? "Non renseigné", nombre: n(r.n) }));
  const [
    total,
    archivees,
    esim,
    perso,
    lStatut,
    lService,
    lOperateur,
    lForfait,
    tTotal,
    tArchives,
    tStatut,
    tCategorie,
    tService,
    mdm,
    nonMdm,
    bonsAttente,
    bonsExpires,
    agentsAvecLigne,
  ] = await Promise.all([
    prisma.mobileLine.count({ where: { archived: false } }),
    prisma.mobileLine.count({ where: { archived: true } }),
    prisma.mobileLine.count({ where: { archived: false, esim: true } }),
    prisma.mobileLine.count({ where: { archived: false, personalDevice: true } }),
    prisma.$queryRaw<
      KN[]
    >`SELECT status k, COUNT(*) n FROM mobile_lines WHERE archived = false GROUP BY status ORDER BY n DESC`,
    prisma.$queryRaw<KN[]>`SELECT COALESCE(sl.name, sa.name) k, COUNT(*) n FROM mobile_lines l
      LEFT JOIN services sl ON sl.id = l.service_id LEFT JOIN agents a ON a.id = l.agent_id
      LEFT JOIN services sa ON sa.id = a.service_id
      WHERE l.archived = false AND l.status <> 'Stock' GROUP BY 1 ORDER BY n DESC, 1`,
    prisma.$queryRaw<
      KN[]
    >`SELECT o.name k, COUNT(*) n FROM mobile_lines l LEFT JOIN plan_types p ON p.id = l.plan_id
      LEFT JOIN operators o ON o.id = p.operator_id WHERE l.archived = false GROUP BY 1 ORDER BY n DESC, 1`,
    prisma.$queryRaw<
      KN[]
    >`SELECT p.name k, COUNT(*) n FROM mobile_lines l LEFT JOIN plan_types p ON p.id = l.plan_id
      WHERE l.archived = false GROUP BY 1 ORDER BY n DESC, 1`,
    prisma.device.count({ where: { archived: false } }),
    prisma.device.count({ where: { archived: true } }),
    prisma.$queryRaw<
      KN[]
    >`SELECT status k, COUNT(*) n FROM devices WHERE archived = false GROUP BY status ORDER BY n DESC`,
    prisma.$queryRaw<
      KN[]
    >`SELECT m.category k, COUNT(*) n FROM devices d LEFT JOIN models m ON m.id = d.model_id
      WHERE d.archived = false GROUP BY 1 ORDER BY n DESC, 1`,
    prisma.$queryRaw<KN[]>`SELECT COALESCE(sd.name, sa.name) k, COUNT(*) n FROM devices d
      LEFT JOIN services sd ON sd.id = d.service_id LEFT JOIN agents a ON a.id = d.agent_id
      LEFT JOIN services sa ON sa.id = a.service_id
      WHERE d.archived = false AND d.status <> 'Stock' GROUP BY 1 ORDER BY n DESC, 1`,
    prisma.device.count({ where: { archived: false, mdm: true } }),
    prisma.device.count({ where: { archived: false, mdm: false } }),
    prisma.bon.count({
      where: { status: "pending", OR: [{ expiresAt: null }, { expiresAt: { gte: new Date() } }] },
    }),
    prisma.bon.count({ where: { status: "pending", expiresAt: { lt: new Date() } } }),
    prisma.mobileLine.findMany({
      where: { archived: false, agentId: { not: null } },
      distinct: ["agentId"],
      select: { agentId: true },
    }),
  ]);
  return {
    lignes: {
      total,
      archivees,
      esim,
      terminal_personnel: perso,
      par_statut: statuts(lStatut),
      par_service: comptes(lService, "service"),
      par_operateur: comptes(lOperateur, "operateur"),
      par_forfait: comptes(lForfait, "forfait"),
    },
    terminaux: {
      total: tTotal,
      archives: tArchives,
      par_statut: statuts(tStatut),
      par_categorie: comptes(tCategorie, "categorie"),
      par_service: comptes(tService, "service"),
      mdm: { enroles: mdm, non_enroles: nonMdm },
    },
    bons: { en_attente: bonsAttente, expires: bonsExpires },
    agents_avec_ligne: agentsAvecLigne.length,
  };
}

/** Exécute une ressource validée : [code HTTP, charge utile]. */
export async function executer(
  r: Ressource,
  c: Critere,
  ids: boolean,
): Promise<[number, Record<string, unknown>]> {
  const base = { version: VERSION_API, ressource: r };
  switch (r) {
    case "etat":
      return [
        200,
        {
          ...base,
          application: "SimCity",
          version_application: process.env.npm_package_version ?? null,
          lecture_seule: true,
          identifiants: ids,
          ressources: RESSOURCES,
          compteurs: {
            lignes: await prisma.mobileLine.count({ where: { archived: false } }),
            terminaux: await prisma.device.count({ where: { archived: false } }),
          },
        },
      ];
    case "ligne": {
      const l = await lignes(c, ids);
      return [
        200,
        { ...base, critere: c, nombre: l.lignes.length, tronque: l.tronque, lignes: l.lignes },
      ];
    }
    case "agent": {
      const a = await agents(c.nom ?? "", ids);
      return [200, { ...base, critere: c, nombre: a.length, agents: a }];
    }
    case "stock":
      return [200, { ...base, ...(await stock()) }];
    case "synthese":
      return [200, { ...base, ...(await synthese()) }];
  }
}
