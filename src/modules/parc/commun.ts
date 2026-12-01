/**
 * Outils communs au parc (lignes, matériels, agents) : journal dans une transaction,
 * annulation des bons en attente, historique d'une entité.
 */
import type { Prisma } from "@/generated/prisma/client";
import { dateHeure } from "@/lib/libelles";
import { prisma } from "@/server/db";

export type Tx = Prisma.TransactionClient;

/** logHistory dans une transaction (l'auteur est le compte connecté). */
export function journal(tx: Tx, auteur: string) {
  return (type: string, id: number, description: string, agentId: number | null = null) =>
    tx.historyLog.create({
      data: { entityType: type, entityId: id, actionDesc: description, author: auteur, agentId },
    });
}

/** cancelPendingBons : les bons en attente ne reflètent plus la dotation. */
export async function annulerBons(
  tx: Tx,
  auteur: string,
  agentId: number | null | undefined,
  raison: string,
): Promise<void> {
  if (!agentId) return;
  const { count } = await tx.bon.updateMany({
    where: { agentId, status: "pending" },
    data: { status: "cancelled", cancelReason: raison },
  });
  if (count > 0) {
    await tx.historyLog.create({
      data: {
        entityType: "agent",
        entityId: agentId,
        actionDesc: `🚫 Bon(s) en attente annulé(s) — ${raison}. Générez un nouveau bon si nécessaire.`,
        author: auteur,
      },
    });
  }
}

export async function nomAgent(tx: Tx, id: number | null): Promise<string> {
  if (!id) return "";
  const a = await tx.agent.findUnique({
    where: { id },
    select: { firstName: true, lastName: true },
  });
  return a ? `${a.firstName ?? ""} ${a.lastName ?? ""}`.trim() : "";
}

export type EntreeHistorique = {
  dt: string;
  action_desc: string;
  agent_name: string;
  author: string | null;
};

/**
 * Historique de plusieurs entités d'un même type (fetchEntityHistory, en une requête) :
 * un libellé qui se termine par « attribué(e) à » est complété du nom de l'agent.
 */
export async function historiques(
  type: string,
  ids: number[],
): Promise<Map<number, EntreeHistorique[]>> {
  const out = new Map<number, EntreeHistorique[]>();
  if (!ids.length) return out;
  const rows = await prisma.historyLog.findMany({
    where: { entityType: type, entityId: { in: ids } },
    orderBy: { actionDate: "desc" },
  });
  const agentIds = [...new Set(rows.map((r) => r.agentId).filter((x): x is number => x !== null))];
  const agents = new Map(
    (
      await prisma.agent.findMany({
        where: { id: { in: agentIds } },
        select: { id: true, firstName: true, lastName: true },
      })
    ).map((a) => [a.id, `${a.firstName ?? ""} ${a.lastName ?? ""}`.trim()]),
  );
  for (const r of rows) {
    const nom = r.agentId ? (agents.get(r.agentId) ?? "") : "";
    let desc = (r.actionDesc ?? "").trim();
    if (/(attribuée? à|affectée? à)\s*$/u.test(desc)) desc += ` ${nom || "Utilisateur inconnu"}`;
    const liste = out.get(r.entityId ?? 0) ?? [];
    liste.push({
      dt: dateHeure(r.actionDate),
      action_desc: desc,
      agent_name: nom,
      author: r.author,
    });
    out.set(r.entityId ?? 0, liste);
  }
  return out;
}

/** Erreur Prisma de contrainte d'unicité (numéro de ligne, IMEI déjà présents). */
export function estDoublon(e: unknown): boolean {
  return Boolean(
    e && typeof e === "object" && "code" in e && (e as { code: string }).code === "P2002",
  );
}
