import { isAuthorizedCron } from "@/server/cron";
import { json } from "@/server/http";
import { executerTache, TACHES } from "@/server/taches";

export const maxDuration = 1800;

/**
 * POST /api/cron/<tâche> : exécute la tâche MAINTENANT. Appelé par la crontab du
 * conteneur cron (une ligne par tâche, à son heure) ou à la main (cron/run-task).
 * 200 = ok ou ignorée, 409 = déjà en cours, 500 = échec : `curl -f` le signale.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ tache: string }> }) {
  if (!(await isAuthorizedCron())) return json({ error: "Non autorisé." }, 401);
  const { tache } = await params;
  if (!(tache in TACHES)) {
    return json({ error: "Tâche inconnue.", taches: Object.keys(TACHES) }, 404);
  }
  const r = await executerTache(tache);
  const code = r.status === "erreur" ? 500 : r.status === "deja_en_cours" ? 409 : 200;
  return json(r, code);
}
