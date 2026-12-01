/**
 * Imports de la maintenance (port d'import_lib.php et de sfr_parc_lib.php, côté base) :
 * comparaison d'un état de parc (CSV ou export SFR) au référentiel, mise à jour ciblée
 * depuis l'export SFR, reprise d'inventaire CSV. Le fichier analysé est mis de côté le
 * temps du contrôle, sous un identifiant aléatoire porté par un cookie.
 */
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { cookies } from "next/headers";
import { fmtFirstName, fmtLastName, phoneCanon } from "@/lib/format";
import { memesNoms, nomTrouveDans } from "@/modules/facturation/analyse";
import {
  categorieDevinee,
  chiffres,
  codeSim,
  donneesCsv,
  type EnregistrementParc,
  normEnTete,
  scinderModele,
  statutParc,
} from "@/modules/maintenance/lecture";
import { prisma } from "@/server/db";

// ── Fichier en attente de confirmation ─────────────────────────────────────

export type Attente = { id: string; nom: string; sha1: string; purge?: boolean; nb?: number };
export type Sorte = "import" | "parc";
const COOKIE: Record<Sorte, string> = {
  import: "simcity_import_attente",
  parc: "simcity_parc_attente",
};

function dossierAttente(): string {
  return path.join(tmpdir(), "simcity-imports");
}

/** Met le fichier de côté ; les fichiers abandonnés depuis plus d'un jour sont effacés. */
export async function mettreDeCote(
  sorte: Sorte,
  octets: Uint8Array,
  nom: string,
  extra: Partial<Attente> = {},
) {
  const dir = dossierAttente();
  await mkdir(dir, { recursive: true });
  // Ménage : les fichiers d'analyse contiennent des données nominatives (et des PIN/PUK).
  for (const f of await readdir(dir).catch(() => [] as string[])) {
    const s = await stat(path.join(dir, f)).catch(() => null);
    if (s && s.mtimeMs < Date.now() - 86_400_000) await rm(path.join(dir, f), { force: true });
  }
  await abandonner(sorte);
  const id = randomBytes(16).toString("hex");
  await writeFile(path.join(dir, id), octets);
  const a: Attente = {
    id,
    nom: nom.slice(0, 120),
    sha1: createHash("sha1").update(octets).digest("hex"),
    ...extra,
  };
  (await cookies()).set(COOKIE[sorte], JSON.stringify(a), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 86_400,
  });
  return a;
}

/** Fichier en attente (et ses octets) ; null s'il n'existe plus. */
export async function enAttente(
  sorte: Sorte,
): Promise<{ attente: Attente; octets: Uint8Array } | null> {
  const brut = (await cookies()).get(COOKIE[sorte])?.value;
  if (!brut) return null;
  try {
    const a = JSON.parse(brut) as Attente;
    if (!/^[0-9a-f]{32}$/.test(a.id)) return null;
    return {
      attente: a,
      octets: new Uint8Array(await readFile(path.join(dossierAttente(), a.id))),
    };
  } catch {
    return null;
  }
}

export async function abandonner(sorte: Sorte): Promise<void> {
  const jar = await cookies();
  const brut = jar.get(COOKIE[sorte])?.value;
  if (brut) {
    try {
      const a = JSON.parse(brut) as Attente;
      if (/^[0-9a-f]{32}$/.test(a.id)) await rm(path.join(dossierAttente(), a.id), { force: true });
    } catch {
      // cookie illisible : rien à effacer
    }
  }
  try {
    jar.delete(COOKIE[sorte]);
  } catch {
    // lecture seule pendant un rendu : le cookie expirera
  }
}

// ── Comparaison au référentiel ─────────────────────────────────────────────

export type LigneRef = {
  id: number;
  phone: string;
  iccid: string;
  status: string;
  archived: boolean;
  simVierge: boolean;
  ln: string;
  fn: string;
  planName: string;
  acct: string;
  imei: string;
  brand: string;
  model: string;
  pin: string;
  pin2: string;
  puk: string;
  puk2: string;
  rio: string;
};

export const ECARTS = [
  "unknown",
  "name",
  "plan",
  "status",
  "billing",
  "iccid",
  "imei",
  "codes",
  "device_swap",
  "imei_absent",
] as const;
export type Ecart = (typeof ECARTS)[number];

export type Comparaison = {
  rows: { rec: EnregistrementParc; app: LigneRef | null; issues: Ecart[] }[];
  counts: Record<Ecart | "total" | "ok" | "missing", number>;
  missing: LigneRef[];
};

/** Compare des enregistrements au référentiel. N'écrit rien. */
export async function comparer(records: EnregistrementParc[]): Promise<Comparaison> {
  const lignes = await prisma.mobileLine.findMany({
    include: { agent: true, plan: true, billing: true, device: { include: { model: true } } },
    orderBy: [{ archived: "desc" }, { id: "asc" }],
  });
  const app = new Map<string, LigneRef>();
  for (const l of lignes) {
    // À numéro égal, la ligne active (triée après les archivées) écrase l'ancienne.
    app.set(phoneCanon(l.phoneNumber), {
      id: l.id,
      phone: l.phoneNumber ?? "",
      iccid: l.iccid ?? "",
      status: l.status ?? "",
      archived: l.archived,
      simVierge: l.simVierge,
      ln: l.agent?.lastName ?? "",
      fn: l.agent?.firstName ?? "",
      planName: l.plan?.name ?? "",
      acct: (l.billing?.accountNumber ?? "").replace(/\s+/g, ""),
      imei: l.device?.imei ?? "",
      brand: l.device?.model?.brand ?? "",
      model: l.device?.model?.name ?? "",
      pin: (l.pin ?? "").trim(),
      pin2: (l.pin2 ?? "").trim(),
      puk: (l.puk ?? "").trim(),
      puk2: (l.puk2 ?? "").trim(),
      rio: (l.rio ?? "").trim(),
    });
  }
  const imeis = new Set(
    (await prisma.device.findMany({ where: { imei: { not: null } }, select: { imei: true } })).map(
      (d) => (d.imei ?? "").replace(/\D/g, ""),
    ),
  );
  const counts = Object.fromEntries(
    [...ECARTS, "total", "ok", "missing"].map((k) => [k, 0]),
  ) as Comparaison["counts"];
  counts.total = records.length;
  const vus = new Set<string>();
  const rows: Comparaison["rows"] = [];
  for (const rec of records) {
    vus.add(rec.phone);
    const a = app.get(rec.phone) ?? null;
    const issues: Ecart[] = [];
    const ajouter = (e: Ecart) => {
      issues.push(e);
      counts[e]++;
    };
    if (!a) ajouter("unknown");
    else {
      const nomSfr = `${rec.last_name} ${rec.first_name}`.trim();
      const nomApp = `${a.ln} ${a.fn}`.trim();
      if (nomSfr && nomApp && !memesNoms(nomSfr, nomApp) && !nomTrouveDans(nomSfr, a.ln, a.fn))
        ajouter("name");
      if (rec.plan && normEnTete(rec.plan) !== normEnTete(a.planName)) ajouter("plan");
      const st = statutParc(rec.status);
      if (st && !a.archived && st !== a.status && a.status !== "Stock") ajouter("status");
      if (rec.billing_acct && rec.billing_acct !== a.acct) ajouter("billing");
      if (rec.iccid && a.iccid.replace(/\D/g, "") !== rec.iccid) ajouter("iccid");
      if (rec.imei_used && a.imei && a.imei.replace(/\D/g, "") !== rec.imei_used) ajouter("imei");
      // Codes SIM : un écart est signalé, jamais les valeurs ; même périmètre que l'application.
      if ((["pin", "pin2", "puk", "puk2", "rio"] as const).some((k) => rec[k] && rec[k] !== a[k]))
        ajouter("codes");
      if (!issues.length) counts.ok++;
    }
    if (rec.imei_used && rec.imei_bought && rec.imei_used !== rec.imei_bought)
      ajouter("device_swap");
    if (rec.imei_used && !imeis.has(rec.imei_used)) ajouter("imei_absent");
    rows.push({ rec, app: a, issues });
  }
  const missing = [...app.entries()]
    .filter(
      ([ph, a]) =>
        !vus.has(ph) && !a.archived && !a.simVierge && !["Resiliated", "Stock"].includes(a.status),
    )
    .map(([, a]) => a);
  counts.missing = missing.length;
  return { rows, counts, missing };
}

// ── Export SFR : mise à jour ciblée (uniquement les postes cochés) ────────

export type Postes = {
  billing: boolean;
  plan: boolean;
  status: boolean;
  iccid: boolean;
  codes: boolean;
  create: boolean;
};

export async function appliquerParc(records: EnregistrementParc[], o: Postes) {
  const fait = {
    billing: 0,
    plan: 0,
    status: 0,
    iccid: 0,
    codes: 0,
    created: 0,
    accounts: 0,
    plans: 0,
  };
  return prisma.$transaction(
    async (tx) => {
      const comptes = new Map(
        (await tx.billingAccount.findMany()).map((b) => [
          (b.accountNumber ?? "").replace(/\s+/g, ""),
          b.id,
        ]),
      );
      const forfaits = new Map(
        (await tx.planType.findMany()).map((p) => [normEnTete(p.name ?? ""), p.id]),
      );
      const toutes = await tx.mobileLine.findMany({
        orderBy: [{ archived: "desc" }, { id: "asc" }],
      });
      // À numéro égal, la ligne active (puis la plus récente) est retenue.
      const parNumero = new Map<string, (typeof toutes)[number]>();
      for (const l of [...toutes].sort(
        (x, y) => Number(y.archived) - Number(x.archived) || x.id - y.id,
      )) {
        parNumero.set(phoneCanon(l.phoneNumber), l);
      }
      for (const rec of records) {
        const ligne = parNumero.get(rec.phone);
        let bid: number | null = null;
        if (rec.billing_acct) {
          if (!comptes.has(rec.billing_acct) && o.billing) {
            const b = await tx.billingAccount.create({
              data: {
                accountNumber: rec.billing_acct,
                name: rec.billing_name || rec.billing_acct,
                notes: "Créé depuis un export de parc SFR",
              },
            });
            comptes.set(rec.billing_acct, b.id);
            fait.accounts++;
          }
          bid = comptes.get(rec.billing_acct) ?? null;
        }
        let pid: number | null = null;
        if (rec.plan) {
          const k = normEnTete(rec.plan);
          if (!forfaits.has(k) && o.plan) {
            const m = /(\d+)\s*(Go|Mo)/i.exec(rec.plan);
            const p = await tx.planType.create({
              data: {
                name: rec.plan,
                dataLimit: m ? `${m[1]}${m[2][0].toUpperCase()}o` : "",
                notes: "Créé depuis un export de parc SFR",
              },
            });
            forfaits.set(k, p.id);
            fait.plans++;
          }
          pid = forfaits.get(k) ?? null;
        }
        const st = statutParc(rec.status);
        if (!ligne) {
          // Création : en stock, sans agent ; jamais une ligne résiliée chez l'opérateur.
          if (!o.create || st === "Resiliated") continue;
          const c = o.codes;
          const l = await tx.mobileLine.create({
            data: {
              phoneNumber: rec.phone,
              iccid: rec.iccid || null,
              planId: pid,
              billingId: bid,
              status: st === "Suspended" ? "Suspended" : "Stock",
              activationDate: rec.activation ? new Date(`${rec.activation}T00:00:00Z`) : null,
              pin: c ? rec.pin || null : null,
              pin2: c ? rec.pin2 || null : null,
              puk: c ? rec.puk || null : null,
              puk2: c ? rec.puk2 || null : null,
              rio: c ? rec.rio || null : null,
              notes: "Créée depuis un export de parc SFR",
            },
          });
          parNumero.set(rec.phone, l);
          fait.created++;
          continue;
        }
        const maj: Record<string, unknown> = {};
        if (o.billing && bid && ligne.billingId !== bid) {
          maj.billingId = bid;
          fait.billing++;
        }
        if (o.plan && pid && ligne.planId !== pid) {
          maj.planId = pid;
          fait.plan++;
        }
        // Jamais sur une ligne archivée ni en stock : le contrôle ne les montre pas.
        if (o.status && st && !ligne.archived && st !== ligne.status && ligne.status !== "Stock") {
          maj.status = st;
          fait.status++;
        }
        // ICCID : seulement si vide côté SimCity (une saisie n'est jamais remplacée).
        if (o.iccid && rec.iccid && !(ligne.iccid ?? "").trim()) {
          maj.iccid = rec.iccid;
          fait.iccid++;
        }
        if (o.codes) {
          let change = false;
          for (const k of ["pin", "pin2", "puk", "puk2", "rio"] as const) {
            if (rec[k] && rec[k] !== (ligne[k] ?? "").trim()) {
              maj[k] = rec[k];
              change = true;
            }
          }
          if (change) fait.codes++;
        }
        if (Object.keys(maj).length)
          await tx.mobileLine.update({ where: { id: ligne.id }, data: maj });
      }
      return fait;
    },
    { timeout: 10 * 60_000 },
  );
}

// ── CSV : contrôle des utilisateurs et import ──────────────────────────────

export type UtilisateurCsv = {
  key: string;
  nom: string;
  prenom: string;
  service: string;
  nb: number;
  agent?: { id: number; nom: string; detail: string };
};

const cleUtilisateur = (nom: string, prenom: string) =>
  `${nom}|${prenom}`.toLocaleLowerCase("fr-FR");

/** Utilisateurs distincts du fichier, rapprochés du référentiel (nom + prénom). */
export async function utilisateursCsv(octets: Uint8Array) {
  const parCle = new Map<string, UtilisateurCsv>();
  for (const r of donneesCsv(octets)) {
    const phone = (r[0] ?? "").replace(/\s+/g, "");
    const imei = (r[10] ?? "").replace(/\D/g, "");
    if (!phone && !imei) continue;
    const nom = fmtLastName(r[2]) ?? "";
    const prenom = fmtFirstName(r[3]) ?? "";
    if (!nom && !prenom) continue;
    const key = cleUtilisateur(nom, prenom);
    const u = parCle.get(key) ?? { key, nom, prenom, service: (r[6] ?? "").trim(), nb: 0 };
    u.nb++;
    parCle.set(key, u);
  }
  const agents = new Map(
    (await prisma.agent.findMany({ where: { archived: false }, include: { service: true } })).map(
      (a) => [cleUtilisateur(a.lastName ?? "", a.firstName ?? ""), a],
    ),
  );
  const matched: UtilisateurCsv[] = [];
  const unmatched: UtilisateurCsv[] = [];
  for (const u of [...parCle.values()].sort((a, b) => a.key.localeCompare(b.key))) {
    const a = agents.get(u.key);
    if (a) {
      matched.push({
        ...u,
        agent: {
          id: a.id,
          nom: `${a.lastName ?? ""} ${a.firstName ?? ""}`.trim(),
          detail: [a.service?.name, a.email].filter(Boolean).join(" · "),
        },
      });
    } else unmatched.push(u);
  }
  return { matched, unmatched };
}

/**
 * Reprise d'inventaire : crée à la volée services, comptes, modèles, opérateurs,
 * forfaits et utilisateurs, puis matériels et lignes. Doublons (numéro, IMEI) ignorés :
 * l'import est rejouable. `carte` : associations décidées au contrôle (clé nom|prénom).
 */
export async function importerCsv(octets: Uint8Array, carte: Map<string, number>) {
  const stats = {
    services: 0,
    models: 0,
    devices: 0,
    lines: 0,
    agents: 0,
    plans: 0,
    billings: 0,
    operators: 0,
  };
  const cache = new Map<string, number>();
  const dateCsv = (s: string) => {
    const t = s.trim();
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t) ?? /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
    if (!m) return null;
    const iso = t.includes("/") ? `${m[3]}-${m[2]}-${m[1]}` : t;
    const d = new Date(`${iso}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? null : d;
  };
  const existantes = new Set(
    (await prisma.mobileLine.findMany({ select: { phoneNumber: true } })).map((l) =>
      phoneCanon(l.phoneNumber),
    ),
  );
  const unique = async (
    cle: string,
    chercher: () => Promise<{ id: number } | null>,
    creer: () => Promise<{ id: number }>,
    stat: keyof typeof stats,
  ) => {
    const c = cache.get(cle);
    if (c) return c;
    let r = await chercher();
    if (!r) {
      r = await creer();
      stats[stat]++;
    }
    cache.set(cle, r.id);
    return r.id;
  };
  for (const r of donneesCsv(octets)) {
    let phone = phoneCanon(r[0] ?? "");
    if (phone.length < 9) phone = "";
    const imei = (r[10] ?? "").replace(/\D/g, "");
    if (!phone && !imei) continue;
    const nom = fmtLastName(r[2]) ?? "";
    const prenom = fmtFirstName(r[3]) ?? "";
    const notes = (r[4] ?? "").trim();
    const cf = (r[5] ?? "").trim();
    const service = (r[6] ?? "").trim();
    const options = (r[7] ?? "").trim();
    const activation = dateCsv(r[9] ?? "");
    const modeleBrut = (r[11] ?? "").trim();
    const forfait = (r[12] ?? "").trim();
    const iccid = chiffres(r[13] ?? "");
    const pin = codeSim(r[14] ?? "", 4, 8);
    const puk = codeSim(r[15] ?? "", 8, 12);
    const operateur = (r[16] ?? "").trim();
    const [marque, modele] = scinderModele(modeleBrut);

    const svcId = service
      ? await unique(
          `s:${service.toLowerCase()}`,
          () => prisma.service.findFirst({ where: { name: service } }),
          () => prisma.service.create({ data: { name: service } }),
          "services",
        )
      : null;
    const billId = cf
      ? await unique(
          `b:${cf.toLowerCase()}`,
          () => prisma.billingAccount.findFirst({ where: { accountNumber: cf } }),
          () => prisma.billingAccount.create({ data: { accountNumber: cf } }),
          "billings",
        )
      : null;
    const modId = modele
      ? await unique(
          `m:${modele.toLowerCase()}_${marque.toLowerCase()}`,
          () => prisma.model.findFirst({ where: { name: modele, brand: marque } }),
          () =>
            prisma.model.create({
              data: { name: modele, brand: marque, category: categorieDevinee(marque, modeleBrut) },
            }),
          "models",
        )
      : null;
    const opId = operateur
      ? await unique(
          `o:${operateur.toLowerCase()}`,
          () => prisma.operator.findFirst({ where: { name: operateur } }),
          () => prisma.operator.create({ data: { name: operateur } }),
          "operators",
        )
      : null;
    // Un forfait est identifié par son nom ET son opérateur.
    const planId = forfait
      ? await unique(
          `p:${forfait.toLowerCase()}_${opId ?? 0}`,
          () => prisma.planType.findFirst({ where: { name: forfait, operatorId: opId } }),
          () => prisma.planType.create({ data: { name: forfait, operatorId: opId } }),
          "plans",
        )
      : null;
    let agtId: number | null = null;
    if (nom || prenom) {
      const associe = carte.get(cleUtilisateur(nom, prenom));
      agtId =
        associe ??
        (await unique(
          `a:${cleUtilisateur(nom, prenom)}`,
          () => prisma.agent.findFirst({ where: { lastName: nom, firstName: prenom } }),
          () => prisma.agent.create({ data: { lastName: nom, firstName: prenom } }),
          "agents",
        ));
      if (svcId)
        await prisma.agent.updateMany({
          where: { id: agtId, serviceId: null },
          data: { serviceId: svcId },
        });
    }
    let devId: number | null = null;
    if (imei) {
      const d = await prisma.device.findUnique({ where: { imei } });
      if (!d) {
        const n = await prisma.device.create({
          data: {
            imei,
            modelId: modId,
            serviceId: svcId,
            status: phone ? "Deployed" : "Stock",
            agentId: agtId,
          },
        });
        devId = n.id;
        stats.devices++;
        if (agtId) {
          await prisma.historyLog.create({
            data: {
              entityType: "device",
              entityId: n.id,
              actionDesc: `Import initial — attribué à ${prenom} ${nom}`,
              author: "Import CSV",
            },
          });
        }
      } else {
        devId = d.id;
        // Une ligne « IMEI seul » ne touche pas un matériel déjà connu.
        if (phone || agtId) {
          await prisma.device.update({
            where: { id: d.id },
            data: { status: "Deployed", serviceId: svcId ?? d.serviceId, agentId: agtId },
          });
        }
      }
    }
    if (phone && !existantes.has(phone)) {
      try {
        const l = await prisma.mobileLine.create({
          data: {
            phoneNumber: phone,
            agentId: agtId,
            billingId: billId,
            planId,
            serviceId: svcId,
            activationDate: activation,
            deviceId: devId,
            iccid: iccid || null,
            pin: pin || null,
            puk: puk || null,
            optionsDetails: options || null,
            status: "Active",
            notes: notes || null,
          },
        });
        existantes.add(phone);
        stats.lines++;
        if (agtId) {
          await prisma.historyLog.create({
            data: {
              entityType: "line",
              entityId: l.id,
              actionDesc: `Import initial — attribuée à ${prenom} ${nom}`,
              author: "Import CSV",
            },
          });
        }
      } catch {
        // doublon ignoré
      }
    }
  }
  return stats;
}

/** Modèle CSV (en-tête au bon format et deux lignes d'exemple), en Windows-1252. */
export function modeleCsv(): Uint8Array {
  const lignes = [
    [
      "LIGNE",
      "(non importé)",
      "NOM",
      "PRENOM",
      "NOTES",
      "COMPTE FACTURATION",
      "SERVICE",
      "OPTIONS",
      "(non importé)",
      "DATE ACTIVATION",
      "IMEI",
      "MODELE",
      "FORFAIT",
      "ICCID",
      "PIN",
      "PUK",
      "OPERATEUR",
    ],
    [
      "0612345678",
      "",
      "DUPONT",
      "Marie",
      "Remplacement écran 2025",
      "CF123456",
      "DSI",
      "Multi-SIM",
      "",
      "01/09/2024",
      "356789104563218",
      "APPLE IPHONE 13",
      "Forfait 20 Go",
      "89330126112233445566",
      "0000",
      "12345678",
      "Orange",
    ],
    [
      "",
      "",
      "",
      "",
      "",
      "",
      "DSI",
      "",
      "",
      "",
      "356789104563219",
      "SAMSUNG GALAXY A54",
      "",
      "",
      "",
      "",
      "",
    ],
  ];
  const texte = lignes
    .map((l) => l.map((v) => (/[;"\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v)).join(";"))
    .join("\r\n");
  // Windows-1252 : les caractères de ce modèle sont tous dans Latin-1.
  return new Uint8Array(Buffer.from(`${texte}\r\n`, "latin1"));
}
