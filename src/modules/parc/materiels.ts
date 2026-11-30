/**
 * Matériels (port de `?page=devices` et des entités device / bulk du traitement POST).
 */
import type { Prisma } from "@/generated/prisma/client";
import { coche, entierOuNull, texte, texteOuNull } from "@/lib/formulaire";
import { dateIso } from "@/lib/libelles";
import { prisma } from "@/server/db";
import type { CurrentUser } from "@/server/guards";
import { annulerBons, estDoublon, historiques, journal, nomAgent } from "./commun";

export const ONGLETS_MATERIELS = {
  active: { libelle: "Matériels Déployés / Réparation", icone: "bi-phone" },
  stock: { libelle: "Stock (Disponibles)", icone: "bi-box-seam" },
  archive: { libelle: "Archives (Perdus / Cassés)", icone: "bi-archive" },
} as const;
export type OngletMateriels = keyof typeof ONGLETS_MATERIELS;

export function ongletMateriels(v: string | undefined): OngletMateriels {
  return v && v in ONGLETS_MATERIELS ? (v as OngletMateriels) : "active";
}

export const CLES_FILTRES = [
  "q",
  "brand",
  "model",
  "category",
  "status",
  "service",
  "agent",
  "line",
  "mdm",
  "from",
  "to",
] as const;
export type Filtres = Record<(typeof CLES_FILTRES)[number], string>;

export function lireFiltres(sp: Record<string, string | undefined>): Filtres {
  return Object.fromEntries(CLES_FILTRES.map((k) => [k, (sp[`f_${k}`] ?? "").trim()])) as Filtres;
}

function jour(v: string): Date | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : null;
}

/** Recherche avancée : critères facultatifs combinés en ET, sur tout l'onglet. */
function conditions(onglet: OngletMateriels, f: Filtres): Prisma.DeviceWhereInput {
  const et: Prisma.DeviceWhereInput[] = [{ archived: onglet === "archive" }];
  if (onglet === "stock") et.push({ status: "Stock" });
  else if (onglet === "active") et.push({ status: { not: "Stock" } });
  if (f.q) {
    const c = { contains: f.q, mode: "insensitive" as const };
    const mots = f.q.split(/\s+/).filter(Boolean);
    et.push({
      OR: [
        { imei: c },
        { imei2: c },
        { serialNumber: c },
        { inventoryLabel: c },
        { notes: c },
        { model: { brand: c } },
        { model: { name: c } },
        { service: { name: c } },
        // « Prénom Nom » ou « Nom Prénom »
        {
          AND: mots.map((m) => ({
            agent: {
              OR: [
                { firstName: { contains: m, mode: "insensitive" as const } },
                { lastName: { contains: m, mode: "insensitive" as const } },
              ],
            },
          })),
        },
      ],
    });
  }
  if (f.brand) et.push({ model: { brand: f.brand } });
  if (f.model) et.push({ modelId: Number.parseInt(f.model, 10) || -1 });
  if (f.category) et.push({ model: { category: f.category } });
  if (f.status) et.push({ status: f.status });
  if (f.mdm === "1" || f.mdm === "0") et.push({ mdm: f.mdm === "1" });
  // « 0 » = sans service, distinct de « peu importe ».
  if (f.service === "0") et.push({ serviceId: null });
  else if (f.service) et.push({ serviceId: Number.parseInt(f.service, 10) || -1 });
  if (f.agent === "yes") et.push({ agentId: { not: null } });
  else if (f.agent === "no") et.push({ agentId: null });
  if (f.line === "yes") et.push({ lines: { some: { archived: false } } });
  else if (f.line === "no") et.push({ lines: { none: { archived: false } } });
  const du = jour(f.from);
  const au = jour(f.to);
  if (du) et.push({ purchaseDate: { gte: du } });
  if (au) et.push({ purchaseDate: { lte: au } });
  return { AND: et };
}

export async function listeMateriels(onglet: OngletMateriels, f: Filtres) {
  const rows = await prisma.device.findMany({
    where: conditions(onglet, f),
    include: {
      agent: { select: { firstName: true, lastName: true } },
      service: { select: { name: true } },
      model: { select: { brand: true, name: true, category: true } },
      lines: { where: { archived: false }, select: { id: true, phoneNumber: true }, take: 1 },
    },
    orderBy: { createdAt: "desc" },
  });
  const hist = await historiques(
    "device",
    rows.map((r) => r.id),
  );
  return rows.map((d) => ({
    ligne: {
      id: d.id,
      imei: d.imei ?? "",
      imei2: d.imei2 ?? "",
      serial_number: d.serialNumber ?? "",
      inventory_label: d.inventoryLabel ?? "",
      model_id: d.modelId,
      status: d.status ?? "",
      agent_id: d.agentId,
      service_id: d.serviceId,
      purchase_date: dateIso(d.purchaseDate),
      mdm: d.mdm,
      notes: d.notes ?? "",
      first_name: d.agent?.firstName ?? "",
      last_name: d.agent?.lastName ?? "",
    },
    marque: d.model?.brand ?? "",
    modele: d.model?.name ?? "",
    categorie: d.model?.category ?? "",
    serviceName: d.service?.name ?? "",
    ligneAssociee: d.lines[0] ?? null,
    achat: d.purchaseDate,
    historique: hist.get(d.id) ?? [],
  }));
}

/** Listes des sélecteurs : formulaire et recherche avancée (valeurs présentes dans le parc). */
export async function listesMateriels(onglet: OngletMateriels) {
  const [modeles, services, statuts] = await Promise.all([
    prisma.model.findMany({ orderBy: [{ brand: "asc" }, { name: "asc" }] }),
    prisma.service.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.device.findMany({
      where: { archived: onglet === "archive", status: { not: null } },
      distinct: ["status"],
      select: { status: true },
      orderBy: { status: "asc" },
    }),
  ]);
  const uniques = (v: (string | null)[]) =>
    [...new Set(v.filter((x): x is string => Boolean(x)))].sort((a, b) => a.localeCompare(b, "fr"));
  return {
    modeles: modeles.map((m) => ({
      value: String(m.id),
      label: `${m.brand ?? ""} ${m.name ?? ""}`,
    })),
    services: services.map((s) => ({ value: String(s.id), label: s.name ?? "" })),
    marques: uniques(modeles.map((m) => m.brand)),
    categories: uniques(modeles.map((m) => m.category)),
    statuts: statuts.map((s) => s.status as string),
  };
}

export type Resultat = { message: string; categorie: "success" | "danger" };
const OK: Resultat = { message: "Opération réussie.", categorie: "success" };

const STATUTS_FORM = new Set(["Stock", "Deployed", "Repair"]);
const STATUT_ARCHIVE: Record<string, string> = {
  Perdu: "Lost",
  Volé: "Lost",
  Cassé: "HS",
  Obsolète: "HS",
};

export async function traiterMateriel(form: FormData, user: CurrentUser): Promise<Resultat> {
  const act = texte(form, "_action");
  const auteur = user.username;
  try {
    if (act === "add" || act === "edit") return await enregistrer(act, form, auteur);
    if (act === "archive") return await archiver(form, auteur);
    if (act === "restore") {
      const id = entierOuNull(form, "_id");
      if (!id) return { message: "Matériel introuvable.", categorie: "danger" };
      await prisma.$transaction(async (tx) => {
        await tx.device.update({
          where: { id },
          data: { archived: false, status: "Stock", agentId: null },
        });
        await journal(tx, auteur)(
          "device",
          id,
          "Matériel restauré depuis les archives vers le Stock",
        );
      });
      return OK;
    }
    if (act === "bulk") return await enMasse(form, auteur);
  } catch (e) {
    if (estDoublon(e))
      return { message: "Cet IMEI existe déjà dans SimCity.", categorie: "danger" };
    throw e;
  }
  return { message: "Action inconnue.", categorie: "danger" };
}

async function enregistrer(act: "add" | "edit", form: FormData, auteur: string): Promise<Resultat> {
  const statutSaisi = texte(form, "status");
  const data = {
    imei: texte(form, "imei") || null,
    imei2: texte(form, "imei2"),
    serialNumber: texte(form, "serial_number"),
    inventoryLabel: texteOuNull(form, "inventory_label"),
    modelId: entierOuNull(form, "model_id"),
    agentId: entierOuNull(form, "agent_id"),
    serviceId: entierOuNull(form, "service_id"),
    purchaseDate: jour(texte(form, "purchase_date")),
    mdm: coche(form, "mdm"),
    notes: texte(form, "notes"),
  };
  const agt = data.agentId;

  if (act === "add") {
    await prisma.$transaction(async (tx) => {
      const d = await tx.device.create({
        data: { ...data, status: STATUTS_FORM.has(statutSaisi) ? statutSaisi : "Stock" },
      });
      if (agt) {
        await journal(tx, auteur)(
          "device",
          d.id,
          `Matériel affecté à ${await nomAgent(tx, agt)}`,
          agt,
        );
        await annulerBons(tx, auteur, agt, "Nouveau matériel affecté");
      }
    });
    return OK;
  }

  const id = entierOuNull(form, "_id");
  if (!id) return { message: "Matériel introuvable.", categorie: "danger" };
  await prisma.$transaction(async (tx) => {
    const log = journal(tx, auteur);
    const avant = await tx.device.findUniqueOrThrow({ where: { id } });
    await tx.device.update({
      where: { id },
      data: { ...data, status: STATUTS_FORM.has(statutSaisi) ? statutSaisi : avant.status },
    });
    // L'enrôlement MDM est une information de conformité : il est tracé.
    if (avant.mdm !== data.mdm) {
      await log(
        "device",
        id,
        data.mdm
          ? "🛡️ Périphérique déclaré piloté par le MDM"
          : "⚠️ Périphérique déclaré non piloté par le MDM",
        agt ?? avant.agentId,
      );
    }
    if (avant.agentId !== agt) {
      if (avant.agentId) {
        await log("device", id, "Matériel retiré de la dotation", avant.agentId);
        await annulerBons(tx, auteur, avant.agentId, "Matériel retiré");
      }
      if (agt) {
        await log("device", id, `Matériel affecté à ${await nomAgent(tx, agt)}`, agt);
        await annulerBons(tx, auteur, agt, "Nouveau matériel affecté");
      } else {
        await log("device", id, "Matériel désattribué (retourné au stock)");
      }
    }
  });
  return OK;
}

async function archiver(form: FormData, auteur: string): Promise<Resultat> {
  const id = entierOuNull(form, "_id");
  if (!id) return { message: "Matériel introuvable.", categorie: "danger" };
  const motif = texte(form, "archive_reason") || "Non précisé";
  const commentaire = texte(form, "archive_comment");
  const aussiLigne = coche(form, "archive_also_line")
    ? entierOuNull(form, "archive_also_line_id")
    : null;
  await prisma.$transaction(async (tx) => {
    const log = journal(tx, auteur);
    const avant = await tx.device.findUniqueOrThrow({ where: { id } });
    await tx.device.update({
      where: { id },
      data: {
        archived: true,
        status: STATUT_ARCHIVE[motif] ?? "HS",
        agentId: null,
        serviceId: null,
      },
    });
    await log(
      "device",
      id,
      `Matériel Archivé — Motif : ${motif}${commentaire ? ` — Commentaire : ${commentaire}` : ""}`,
      avant.agentId,
    );
    await annulerBons(tx, auteur, avant.agentId, `Matériel archivé — ${motif}`);
    const lignes = await tx.mobileLine.findMany({ where: { deviceId: id, archived: false } });
    for (const l of lignes) {
      if (aussiLigne && l.id === aussiLigne) {
        await tx.mobileLine.update({
          where: { id: l.id },
          data: {
            archived: true,
            status: "Resiliated",
            deviceId: null,
            agentId: null,
            serviceId: null,
          },
        });
        await log(
          "line",
          l.id,
          `Ligne archivée automatiquement — téléphone associé archivé (${motif})${commentaire ? ` — ${commentaire}` : ""}`,
          l.agentId,
        );
      } else {
        await tx.mobileLine.update({ where: { id: l.id }, data: { deviceId: null } });
        await log(
          "line",
          l.id,
          "Matériel dissocié automatiquement (Terminal déclaré HS/Perdu/Archivé)",
          l.agentId,
        );
      }
      await annulerBons(tx, auteur, l.agentId, `Téléphone de la ligne archivé — ${motif}`);
    }
  });
  return OK;
}

async function enMasse(form: FormData, auteur: string): Promise<Resultat> {
  const action = texte(form, "bulk_action");
  const ids = form
    .getAll("bulk_ids[]")
    .map((v) => Number.parseInt(String(v), 10))
    .filter((n) => Number.isInteger(n) && n > 0);
  if (!ids.length) return { message: "Aucun élément sélectionné.", categorie: "danger" };
  if (action !== "archive" && action !== "restore") {
    return { message: "Action invalide.", categorie: "danger" };
  }
  await prisma.$transaction(async (tx) => {
    const log = journal(tx, auteur);
    for (const id of ids) {
      if (action === "archive") {
        const avant = await tx.device.findUnique({ where: { id } });
        if (!avant) continue;
        await tx.device.update({
          where: { id },
          data: { archived: true, status: "HS", agentId: null, serviceId: null },
        });
        await log("device", id, "Archivage en masse", avant.agentId);
        await annulerBons(tx, auteur, avant.agentId, "Matériel archivé en masse");
        await tx.mobileLine.updateMany({ where: { deviceId: id }, data: { deviceId: null } });
      } else {
        await tx.device.update({
          where: { id },
          data: { archived: false, status: "Stock", agentId: null },
        });
        await log("device", id, "Restauration en masse");
      }
    }
  });
  return { message: `${ids.length} élément(s) traité(s) avec succès.`, categorie: "success" };
}
