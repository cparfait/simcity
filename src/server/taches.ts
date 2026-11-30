/**
 * Tâches planifiées. L'HORAIRE vit uniquement dans la crontab du conteneur cron
 * (cron/crontab) : une ligne par tâche, qui appelle POST /api/cron/<tâche>.
 * Ici, seulement ce que fait chaque tâche, et son journal (table cron_runs).
 *
 * Deux exécutions d'une même tâche ne se chevauchent jamais : une ligne
 * « en_cours » est unique par tâche (index partiel en base). Une ligne restée
 * « en_cours » plus de DUREE_MAX (processus tué) est close en erreur au passage
 * suivant, pour ne pas bloquer la tâche indéfiniment.
 */
import { relancerValideurs } from "@/modules/demandes/server";
import { prisma } from "@/server/db";
import { journal } from "@/server/log";
import { sauvegarder } from "@/server/sauvegarde";

const DUREE_MAX_MS = 2 * 3600_000;

type Issue = { status: "ok" | "ignoree"; message: string };

export const TACHES: Record<string, { libelle: string; executer: () => Promise<Issue> }> = {
  sauvegarde: {
    libelle: "Sauvegarde de la base et des fichiers téléversés",
    executer: async () => {
      const r = await sauvegarder();
      const parties = [`base : ${r.dump}`];
      if (r.archive) parties.push(`fichiers : ${r.archive}`);
      if (r.purges) parties.push(`${r.purges} ancienne(s) copie(s) supprimée(s)`);
      return { status: "ok", message: parties.join(" ; ") };
    },
  },
  relances: {
    libelle: "Relance des valideurs des demandes de téléphone",
    executer: async () => {
      const { envoyees, echecs } = await relancerValideurs();
      if (!envoyees && !echecs) return { status: "ok", message: "Aucun valideur à relancer." };
      return {
        status: "ok",
        message: `${envoyees} relance(s) envoyée(s)${echecs ? `, ${echecs} en échec` : ""}.`,
      };
    },
  },
};

export type ResultatTache = {
  tache: string;
  status: "ok" | "ignoree" | "erreur" | "deja_en_cours";
  message: string;
  dureeMs: number;
};

export async function executerTache(tache: string): Promise<ResultatTache> {
  const def = TACHES[tache];
  if (!def) throw new Error(`Tâche inconnue : ${tache}`);
  const debut = Date.now();

  await prisma.cronRun.updateMany({
    where: { task: tache, status: "en_cours", startedAt: { lt: new Date(debut - DUREE_MAX_MS) } },
    data: {
      status: "erreur",
      finishedAt: new Date(),
      message: "Interrompue (aucune fin enregistrée).",
    },
  });

  let runId: number;
  try {
    runId = (await prisma.cronRun.create({ data: { task: tache, status: "en_cours" } })).id;
  } catch {
    // Violation de l'index unique « une exécution en cours par tâche ».
    return {
      tache,
      status: "deja_en_cours",
      message: "Une exécution est déjà en cours.",
      dureeMs: 0,
    };
  }

  let issue: { status: "ok" | "ignoree" | "erreur"; message: string };
  try {
    issue = await def.executer();
  } catch (e) {
    issue = { status: "erreur", message: e instanceof Error ? e.message : String(e) };
    journal.erreur("cron", `Tâche « ${tache} » en échec`, { erreur: e });
  }
  await prisma.cronRun.update({
    where: { id: runId },
    data: { status: issue.status, message: issue.message, finishedAt: new Date() },
  });
  return { tache, ...issue, dureeMs: Date.now() - debut };
}
