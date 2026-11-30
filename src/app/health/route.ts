import { prisma } from "@/server/db";
import { json } from "@/server/http";

/**
 * GET /health : sonde de supervision, sans authentification. L'application et la
 * base répondent, et la dernière sauvegarde planifiée a réussi il y a moins de 26 h.
 * 200 = OK, 503 = problème. Aucun détail métier.
 */
export async function GET() {
  const out: Record<string, unknown> = { app: "ok", database: "ok", sauvegarde: "ok" };
  let code = 200;
  try {
    const derniere = await prisma.cronRun.findFirst({
      where: { task: "sauvegarde", status: "ok" },
      orderBy: { startedAt: "desc" },
    });
    if (!derniere) out.sauvegarde = "jamais";
    else {
      const ageH = (Date.now() - derniere.startedAt.getTime()) / 3_600_000;
      out.sauvegarde_il_y_a_h = Math.round(ageH * 10) / 10;
      if (ageH > 26) {
        out.sauvegarde = "en_retard";
        code = 503;
      }
    }
  } catch {
    out.database = "erreur";
    out.sauvegarde = "inconnue";
    code = 503;
  }
  out.status = code === 200 ? "ok" : "error";
  return json(out, code);
}
