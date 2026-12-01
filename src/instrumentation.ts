/**
 * Démarrage du serveur Node : amorçage idempotent de la base (réglages par
 * défaut, compte initial), comme schema.php le faisait à chaque requête.
 * Les tâches planifiées, elles, ne tournent PAS ici : la crontab du conteneur
 * cron les appelle (POST /api/cron/<tâche>), une ligne par tâche.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.SIMCITY_SKIP_BOOT === "true") return;
  try {
    const { amorcer } = await import("@/server/amorcage");
    await amorcer({ annoncer: true });
  } catch (e) {
    console.error("[boot] amorçage impossible :", e);
  }
}
