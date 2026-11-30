/**
 * Journal des actions (port de logHistory) : une table unique `history_logs`
 * pour toutes les entités (ligne, matériel, agent, bon, demande, admin…).
 */
import { prisma } from "@/server/db";

export async function logHistory(
  entityType: string,
  entityId: number,
  description: string,
  auteur: string,
  agentId: number | null = null,
): Promise<void> {
  await prisma.historyLog.create({
    data: { entityType, entityId, actionDesc: description, author: auteur, agentId },
  });
}
