/**
 * Utilisateurs (agents) : bénéficiaires des dotations (port de l'onglet `refs&tab=agents`
 * et de l'entité `agent` du traitement POST).
 */
import { fmtEmail, fmtFirstName, fmtLastName } from "@/lib/format";
import { entierOuNull, texte, texteOuNull } from "@/lib/formulaire";
import { prisma } from "@/server/db";
import type { CurrentUser } from "@/server/guards";
import { logHistory } from "@/server/historique";

export type LigneAgent = {
  id: number;
  last_name: string;
  first_name: string;
  fonction: string;
  email: string;
  service_id: number | null;
  service_name: string;
  archived: boolean;
};

export async function listeAgents(archives: boolean) {
  const [rows, actifs, partis] = await Promise.all([
    prisma.agent.findMany({
      where: { archived: archives },
      include: { service: { select: { name: true } } },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
    prisma.agent.count({ where: { archived: false } }),
    prisma.agent.count({ where: { archived: true } }),
  ]);
  const lignes: LigneAgent[] = rows.map((a) => ({
    id: a.id,
    last_name: a.lastName ?? "",
    first_name: a.firstName ?? "",
    fonction: a.fonction ?? "",
    email: a.email ?? "",
    service_id: a.serviceId,
    service_name: a.service?.name ?? "",
    archived: a.archived,
  }));
  return { lignes, actifs, partis };
}

/** Annule les bons en attente d'un agent (port de cancelPendingBons). */
export async function annulerBonsEnAttente(
  agentId: number,
  raison: string,
  auteur: string,
): Promise<number> {
  const { count } = await prisma.bon.updateMany({
    where: { agentId, status: "pending" },
    data: { status: "cancelled", cancelReason: raison },
  });
  if (count > 0) {
    await logHistory(
      "agent",
      agentId,
      `🚫 Bon(s) en attente annulé(s) — ${raison}. Générez un nouveau bon si nécessaire.`,
      auteur,
    );
  }
  return count;
}

export type Resultat = { message: string; categorie: "success" | "danger" };

export async function traiterAgent(form: FormData, user: CurrentUser): Promise<Resultat> {
  const act = texte(form, "_action");
  const id = entierOuNull(form, "_id");
  const auteur = user.username;
  const champs = () => ({
    firstName: fmtFirstName(texte(form, "first_name")),
    lastName: fmtLastName(texte(form, "last_name")),
    fonction: texteOuNull(form, "fonction"),
    email: fmtEmail(texteOuNull(form, "email")),
    serviceId: entierOuNull(form, "service_id"),
  });

  if (act === "add") {
    const a = await prisma.agent.create({ data: champs() });
    await logHistory("agent", a.id, "Création de la fiche utilisateur", auteur);
    return { message: "Opération réussie.", categorie: "success" };
  }
  if (!id) return { message: "Utilisateur introuvable.", categorie: "danger" };

  if (act === "edit") {
    await prisma.agent.update({ where: { id }, data: champs() });
    await logHistory("agent", id, "Mise à jour des coordonnées", auteur, id);
    return { message: "Opération réussie.", categorie: "success" };
  }

  if (act === "archive") {
    // Départ de la société : bons en attente annulés, matériels et lignes rendus au
    // stock, le tout dans une transaction (rien d'incohérent en cas d'erreur).
    await prisma.$transaction(async (tx) => {
      const agt = await tx.agent.findUniqueOrThrow({ where: { id } });
      const nom = `${agt.firstName ?? ""} ${agt.lastName ?? ""}`.trim();
      const journal = (type: string, eid: number, desc: string, agentId: number | null = null) =>
        tx.historyLog.create({
          data: { entityType: type, entityId: eid, actionDesc: desc, author: auteur, agentId },
        });
      await tx.agent.update({ where: { id }, data: { archived: true } });
      await journal("agent", id, "Agent archivé (départ de la société)", id);

      const raison = "Agent archivé (départ de la société)";
      const { count } = await tx.bon.updateMany({
        where: { agentId: id, status: "pending" },
        data: { status: "cancelled", cancelReason: raison },
      });
      if (count > 0) {
        await journal(
          "agent",
          id,
          `🚫 Bon(s) en attente annulé(s) — ${raison}. Générez un nouveau bon si nécessaire.`,
        );
      }

      const materiels = await tx.device.findMany({
        where: { agentId: id, archived: false },
        select: { id: true },
      });
      if (materiels.length) {
        await tx.device.updateMany({
          where: { agentId: id, archived: false },
          data: { status: "Stock", agentId: null, serviceId: null },
        });
        for (const d of materiels) {
          await journal(
            "device",
            d.id,
            `Retourné au stock automatiquement (Agent "${nom}" a quitté la société)`,
          );
        }
      }

      const lignes = await tx.mobileLine.findMany({
        where: { agentId: id, archived: false },
        select: { id: true, deviceId: true },
      });
      for (const l of lignes) {
        await journal(
          "line",
          l.id,
          `Ligne libérée automatiquement (Agent "${nom}" a quitté la société)`,
        );
        if (l.deviceId) {
          await tx.device.updateMany({
            where: { id: l.deviceId, archived: false },
            data: { status: "Stock", agentId: null, serviceId: null },
          });
          await journal(
            "device",
            l.deviceId,
            `Retourné au stock automatiquement via libération de ligne (Agent "${nom}")`,
          );
        }
      }
      if (lignes.length) {
        await tx.mobileLine.updateMany({
          where: { agentId: id, archived: false },
          data: { agentId: null, serviceId: null, deviceId: null, status: "Stock" },
        });
      }
    });
    return { message: "Opération réussie.", categorie: "success" };
  }

  if (act === "restore") {
    await prisma.agent.update({ where: { id }, data: { archived: false } });
    await logHistory("agent", id, "Agent restauré (retour dans la société)", auteur, id);
    return { message: "Opération réussie.", categorie: "success" };
  }

  return { message: "Action inconnue.", categorie: "danger" };
}
