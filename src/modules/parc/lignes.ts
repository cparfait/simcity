/**
 * Lignes & SIM (port de `?page=lines` et des entités line / sim_swap / bulk du
 * traitement POST). Chaque action s'exécute dans une transaction : une erreur à
 * mi-parcours annule tout, comme en PHP.
 */
import { phoneCanon } from "@/lib/format";
import { coche, entierOuNull, texte, texteOuNull } from "@/lib/formulaire";
import { dateIso } from "@/lib/libelles";
import { prisma } from "@/server/db";
import type { CurrentUser } from "@/server/guards";
import { annulerBons, estDoublon, historiques, journal, nomAgent } from "./commun";

export const ONGLETS_LIGNES = {
  active: { libelle: "Lignes Actives", icone: "bi-telephone" },
  stock: { libelle: "Stock et SIM vierges", icone: "bi-box-seam" },
  suspended: { libelle: "Lignes suspendues", icone: "bi-pause-circle" },
  archive: { libelle: "Lignes Résiliées (Archives)", icone: "bi-archive" },
} as const;
export type OngletLignes = keyof typeof ONGLETS_LIGNES;

export function ongletLignes(v: string | undefined): OngletLignes {
  return v && v in ONGLETS_LIGNES ? (v as OngletLignes) : "active";
}

export async function listeLignes(onglet: OngletLignes) {
  const archive = onglet === "archive";
  const where =
    onglet === "stock"
      ? { archived: false, status: "Stock" }
      : onglet === "suspended"
        ? { archived: false, status: "Suspended" }
        : archive
          ? { archived: true }
          : { archived: false, status: { notIn: ["Stock", "Suspended"] } };
  const rows = await prisma.mobileLine.findMany({
    where,
    include: {
      agent: { select: { firstName: true, lastName: true } },
      service: { select: { name: true } },
      billing: { select: { accountNumber: true } },
      plan: { select: { name: true, operator: { select: { name: true } } } },
      device: {
        select: { imei: true, serialNumber: true, model: { select: { brand: true, name: true } } },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  const hist = await historiques(
    "line",
    rows.map((r) => r.id),
  );
  return rows.map((l) => ({
    ligne: {
      id: l.id,
      phone_number: l.phoneNumber ?? "",
      iccid: l.iccid ?? "",
      pin: l.pin ?? "",
      pin2: l.pin2 ?? "",
      puk: l.puk ?? "",
      puk2: l.puk2 ?? "",
      rio: l.rio ?? "",
      agent_id: l.agentId,
      billing_id: l.billingId,
      plan_id: l.planId,
      service_id: l.serviceId,
      device_id: l.deviceId,
      activation_date: dateIso(l.activationDate),
      options_details: l.optionsDetails ?? "",
      status: l.status ?? "",
      notes: l.notes ?? "",
      personal_device: l.personalDevice,
      sim_vierge: l.simVierge,
      esim: l.esim,
      eid: l.eid ?? "",
      activation_code: l.activationCode ?? "",
      first_name: l.agent?.firstName ?? "",
      last_name: l.agent?.lastName ?? "",
      brand: l.device?.model?.brand ?? "",
      model_name: l.device?.model?.name ?? "",
      serial_number: l.device?.serialNumber ?? "",
      imei: l.device?.imei ?? "",
    },
    serviceName: l.service?.name ?? "",
    compte: l.billing?.accountNumber ?? "",
    forfait: l.plan?.name ?? "",
    operateur: l.plan?.operator?.name ?? "",
    canon: phoneCanon(l.phoneNumber),
    historique: hist.get(l.id) ?? [],
  }));
}

export type LigneListe = Awaited<ReturnType<typeof listeLignes>>[number];

/** Listes des sélecteurs du formulaire et du changement de SIM. */
export async function listesFormulaireLigne() {
  const [services, plans, comptes, materiels, simStock] = await Promise.all([
    prisma.service.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.planType.findMany({ include: { operator: { select: { name: true } } } }),
    prisma.billingAccount.findMany({ orderBy: { name: "asc" } }),
    prisma.device.findMany({
      where: { archived: false, status: "Stock" },
      include: { model: { select: { brand: true, name: true } } },
    }),
    prisma.mobileLine.findMany({
      where: { archived: false, simVierge: true },
      select: { id: true, iccid: true, pin: true, puk: true, esim: true },
      orderBy: { iccid: "asc" },
    }),
  ]);
  const cmp = (a: string, b: string) => a.localeCompare(b, "fr");
  return {
    services: services.map((s) => ({ value: String(s.id), label: s.name ?? "" })),
    forfaits: plans
      .map((p) => ({
        value: String(p.id),
        label: `${p.operator?.name ? `${p.operator.name} — ` : ""}${p.name ?? ""}`,
        tri: `${p.operator?.name ?? ""}\u0000${p.name ?? ""}`,
      }))
      .sort((a, b) => cmp(a.tri, b.tri))
      .map(({ value, label }) => ({ value, label })),
    comptes: comptes.map((b) => ({
      value: String(b.id),
      label: `${b.accountNumber ?? ""} - ${b.name ?? ""}`,
    })),
    materiels: materiels
      .sort((a, b) =>
        cmp(
          `${a.model?.brand ?? ""} ${a.model?.name ?? ""}`,
          `${b.model?.brand ?? ""} ${b.model?.name ?? ""}`,
        ),
      )
      .map((d) => ({
        value: String(d.id),
        label: `${d.model?.brand ?? ""} ${d.model?.name ?? ""} (S/N: ${d.serialNumber || d.imei || ""})`,
      })),
    simStock,
  };
}

export type Resultat = { message: string; categorie: "success" | "danger" | "warning" };
const OK: Resultat = { message: "Opération réussie.", categorie: "success" };

function dateOuNull(v: string | null): Date | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  return new Date(`${v}T00:00:00Z`);
}

/** Les champs communs à l'ajout et à la modification. */
function champsLigne(form: FormData) {
  return {
    iccid: texte(form, "iccid"),
    pin: texte(form, "pin"),
    pin2: texte(form, "pin2"),
    puk: texte(form, "puk"),
    puk2: texte(form, "puk2"),
    rio: texte(form, "rio"),
    agentId: entierOuNull(form, "agent_id"),
    billingId: entierOuNull(form, "billing_id"),
    planId: entierOuNull(form, "plan_id"),
    serviceId: entierOuNull(form, "service_id"),
    deviceId: entierOuNull(form, "device_id"),
    activationDate: dateOuNull(texteOuNull(form, "activation_date")),
    optionsDetails: texte(form, "options_details"),
    notes: texte(form, "notes"),
    personalDevice: coche(form, "personal_device"),
    esim: coche(form, "esim"),
    eid: texteOuNull(form, "eid"),
    activationCode: texteOuNull(form, "activation_code"),
  };
}

const STATUTS_LIGNE = new Set(["Active", "Stock", "Suspended"]);

export async function traiterLigne(form: FormData, user: CurrentUser): Promise<Resultat> {
  const act = texte(form, "_action");
  const auteur = user.username;
  try {
    if (act === "add" || act === "edit") return await enregistrer(act, form, auteur);
    if (act === "archive") return await archiver(form, auteur);
    if (act === "restore") {
      const id = entierOuNull(form, "_id");
      if (!id) return { message: "Ligne introuvable.", categorie: "danger" };
      await prisma.$transaction(async (tx) => {
        await tx.mobileLine.update({
          where: { id },
          data: { archived: false, status: "Stock", agentId: null },
        });
        await journal(tx, auteur)("line", id, "Restaurée depuis les archives");
      });
      return OK;
    }
    if (act === "swap") return await changerSim(form, auteur);
    if (act === "bulk") return await enMasse(form, auteur);
  } catch (e) {
    if (estDoublon(e)) {
      return { message: "Ce numéro de ligne existe déjà dans SimCity.", categorie: "danger" };
    }
    throw e;
  }
  return { message: "Action inconnue.", categorie: "danger" };
}

async function enregistrer(act: "add" | "edit", form: FormData, auteur: string): Promise<Resultat> {
  const c = champsLigne(form);
  const numeroSaisi = texte(form, "phone_number").replaceAll(" ", "");
  const statutSaisi = texte(form, "status");

  if (act === "add") {
    const simVierge = coche(form, "sim_vierge");
    await prisma.$transaction(async (tx) => {
      const log = journal(tx, auteur);
      const l = await tx.mobileLine.create({
        data: {
          ...c,
          phoneNumber: simVierge || !numeroSaisi ? null : numeroSaisi,
          status: simVierge ? "Stock" : STATUTS_LIGNE.has(statutSaisi) ? statutSaisi : "Stock",
          simVierge,
        },
      });
      if (c.agentId) {
        await log(
          "line",
          l.id,
          `Ligne/SIM${c.esim ? " (eSIM)" : " "} attribuée à ${await nomAgent(tx, c.agentId)}`,
          c.agentId,
        );
        await annulerBons(tx, auteur, c.agentId, "Nouvelle ligne attribuée");
      }
      if (c.deviceId) {
        await tx.device.update({
          where: { id: c.deviceId },
          data: { status: "Deployed", agentId: c.agentId, serviceId: c.serviceId },
        });
        await log("device", c.deviceId, "Déployé et associé à la ligne", c.agentId);
      }
    });
    return OK;
  }

  const id = entierOuNull(form, "_id");
  if (!id) return { message: "Ligne introuvable.", categorie: "danger" };
  await prisma.$transaction(async (tx) => {
    const log = journal(tx, auteur);
    const avant = await tx.mobileLine.findUniqueOrThrow({ where: { id } });
    // Le formulaire de modification n'a pas de case « SIM vierge » : une SIM vierge
    // le reste tant qu'aucun numéro n'est saisi. (En PHP, la modifier lui retirait ce
    // statut et enregistrait un numéro vide.)
    const simVierge = avant.simVierge && !numeroSaisi;
    await tx.mobileLine.update({
      where: { id },
      data: {
        ...c,
        phoneNumber: numeroSaisi || null,
        status: simVierge ? "Stock" : STATUTS_LIGNE.has(statutSaisi) ? statutSaisi : avant.status,
        simVierge,
      },
    });
    const ancienAgt = avant.agentId;
    const ancienDev = avant.deviceId;
    const { agentId: agt, deviceId: dev, serviceId: svc } = c;

    if (ancienAgt !== agt) {
      if (ancienAgt) await log("line", id, "Ligne retirée de la dotation", ancienAgt);
      if (agt) await log("line", id, `Ligne/SIM attribuée à ${await nomAgent(tx, agt)}`, agt);
      else await log("line", id, "Ligne désattribuée");
      // Changement d'utilisateur → bons en attente annulés des deux côtés.
      await annulerBons(tx, auteur, agt, "Ligne transférée à cet agent");
      await annulerBons(tx, auteur, ancienAgt, "Ligne retirée de la dotation");
    }

    if (ancienDev !== dev) {
      if (ancienDev) {
        await tx.device.update({
          where: { id: ancienDev },
          data: { status: "Stock", agentId: null, serviceId: null },
        });
        await log("device", ancienDev, "Détaché de la ligne (Retour au stock)", ancienAgt);
      }
      if (dev) {
        await tx.device.update({
          where: { id: dev },
          data: { status: "Deployed", agentId: agt, serviceId: svc },
        });
        await log("device", dev, "Associé à la ligne", agt);
      }
      // Téléphone changé → les bons en attente ne reflètent plus la dotation.
      await annulerBons(tx, auteur, agt, "Téléphone associé modifié sur la ligne");
      if (ancienAgt && ancienAgt !== agt) {
        await annulerBons(tx, auteur, ancienAgt, "Téléphone retiré de la ligne");
      }
    } else if (dev && ancienAgt !== agt) {
      await tx.device.update({ where: { id: dev }, data: { agentId: agt, serviceId: svc } });
      await log("device", dev, "Transféré suite au changement d'utilisateur sur la ligne", agt);
    }
  });
  return OK;
}

async function archiver(form: FormData, auteur: string): Promise<Resultat> {
  const id = entierOuNull(form, "_id");
  if (!id) return { message: "Ligne introuvable.", categorie: "danger" };
  const motif = texte(form, "archive_reason") || "Résiliation";
  const commentaire = texte(form, "archive_comment");
  await prisma.$transaction(async (tx) => {
    const log = journal(tx, auteur);
    const avant = await tx.mobileLine.findUniqueOrThrow({ where: { id } });
    await tx.mobileLine.update({
      where: { id },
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
      id,
      `Ligne Archivée — Motif : ${motif}${commentaire ? ` — Commentaire : ${commentaire}` : ""}`,
      avant.agentId,
    );
    await annulerBons(tx, auteur, avant.agentId, `Ligne archivée — ${motif}`);
    const devId = avant.deviceId;
    if (!devId) return;
    const aussi =
      coche(form, "archive_also_device") && entierOuNull(form, "archive_also_device_id") === devId;
    if (aussi) {
      const dev = await tx.device.findUniqueOrThrow({ where: { id: devId } });
      await tx.device.update({
        where: { id: devId },
        data: { archived: true, status: "HS", agentId: null, serviceId: null },
      });
      await log(
        "device",
        devId,
        `Matériel archivé automatiquement — ligne associée archivée (${motif})${commentaire ? ` — ${commentaire}` : ""}`,
      );
      await annulerBons(tx, auteur, dev.agentId, "Téléphone archivé avec la ligne");
    } else {
      await tx.device.update({
        where: { id: devId },
        data: { status: "Stock", agentId: null, serviceId: null },
      });
      await log(
        "device",
        devId,
        "Retourné au stock automatiquement (La ligne a été résiliée/archivée)",
      );
    }
  });
  return OK;
}

async function changerSim(form: FormData, auteur: string): Promise<Resultat> {
  const lid = entierOuNull(form, "line_id");
  if (!lid) return { message: "Ligne introuvable.", categorie: "danger" };
  const nouvelIccid = texte(form, "new_iccid").replace(/[^a-zA-Z0-9]/g, "");
  const nouveauPin = texte(form, "new_pin");
  const nouveauPuk = texte(form, "new_puk");
  const motif = texte(form, "reason") || "Non précisé";
  const nouvelEid = texteOuNull(form, "new_eid");
  const nouveauCode = texteOuNull(form, "new_activation_code");
  const simStock = entierOuNull(form, "stock_sim_id");

  const agentId = await prisma.$transaction(async (tx) => {
    const cur = await tx.mobileLine.findUniqueOrThrow({ where: { id: lid } });
    // Une SIM vierge du stock choisie : elle quitte le stock (sa fiche est supprimée).
    if (simStock) await tx.mobileLine.deleteMany({ where: { id: simStock, simVierge: true } });
    await tx.simHistory.create({
      data: {
        lineId: lid,
        oldIccid: cur.iccid,
        oldPin: cur.pin,
        oldPuk: cur.puk,
        newIccid: nouvelIccid,
        newPin: nouveauPin,
        newPuk: nouveauPuk,
        reason: motif,
        author: auteur,
      },
    });
    await tx.mobileLine.update({
      where: { id: lid },
      data: {
        iccid: nouvelIccid,
        pin: nouveauPin,
        puk: nouveauPuk,
        simVierge: false,
        ...(nouvelEid !== null ? { eid: nouvelEid } : {}),
        ...(nouveauCode !== null ? { activationCode: nouveauCode } : {}),
      },
    });
    await journal(tx, auteur)(
      "line",
      lid,
      `🔄 Changement de SIM — Motif : ${motif} (ancien ICCID : ${cur.iccid ?? ""})`,
      cur.agentId,
    );
    await annulerBons(tx, auteur, cur.agentId, `Changement de carte SIM (${motif})`);
    return cur.agentId;
  });

  if (!agentId)
    return { message: "Changement de SIM enregistré avec succès.", categorie: "success" };
  const migrationEsim = /esim/i.test(motif) || nouvelEid !== null || nouveauCode !== null;
  return {
    message: migrationEsim
      ? "Migration eSIM enregistrée — un nouveau bon de remise doit être généré et signé. Générez-le via l'icône 🖨️ de la ligne ou la fiche agent."
      : "Changement de SIM enregistré. Un nouveau bon de remise doit être généré et signé.",
    categorie: "success",
  };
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
        const avant = await tx.mobileLine.findUnique({ where: { id } });
        if (!avant) continue;
        await tx.mobileLine.update({
          where: { id },
          data: {
            archived: true,
            status: "Resiliated",
            deviceId: null,
            agentId: null,
            serviceId: null,
          },
        });
        await log("line", id, "Archivage en masse", avant.agentId);
        await annulerBons(tx, auteur, avant.agentId, "Ligne archivée en masse");
        if (avant.deviceId) {
          await tx.device.update({
            where: { id: avant.deviceId },
            data: { status: "Stock", agentId: null, serviceId: null },
          });
          await log("device", avant.deviceId, "Retour stock auto (archivage masse ligne)");
        }
      } else {
        await tx.mobileLine.update({
          where: { id },
          data: { archived: false, status: "Stock", agentId: null },
        });
        await log("line", id, "Restauration en masse");
      }
    }
  });
  return { message: `${ids.length} élément(s) traité(s) avec succès.`, categorie: "success" };
}
