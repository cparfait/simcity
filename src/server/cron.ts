import { timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";

/**
 * Autorisation des routes `/api/cron/<tâche>` : secret partagé `CRON_SECRET`, envoyé par
 * le conteneur cron dans l'en-tête `x-cron-secret`, comparé à temps constant.
 *
 * Sans secret configuré, aucune route n'est ouverte. La restriction d'origine
 * appartient au reverse proxy : il ne doit pas exposer `/api/cron/` (Next.js pose
 * lui-même les en-têtes X-Forwarded-*, ils ne permettent pas de distinguer un appel
 * interne d'un appel externe — constat fait sur sentinelle-next).
 */
/** Variables d'environnement (process.env, ou un jeu fourni par les tests). */
type Env = Record<string, string | undefined>;

export function autoriseCron(h: Headers, env: Env = process.env): boolean {
  const secret = env.CRON_SECRET;
  // Pas de secret configuré → aucune route ouverte. L'absence de configuration ne
  // doit pas se traduire par une absence de contrôle.
  if (!secret) return false;

  const provided = h.get("x-cron-secret");
  if (!provided) return false;
  // Comparaison à temps constant.
  // Le contrôle de longueur préalable évite que `timingSafeEqual` ne lève sur une
  // simple tentative erronée — ce qui transformerait un refus en erreur 500.
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Vérifie le secret partagé envoyé par le conteneur cron. */
export async function isAuthorizedCron(): Promise<boolean> {
  return autoriseCron(await headers());
}
