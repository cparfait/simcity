import { getSettings } from "@/server/config-store";
import { getCurrentUser } from "@/server/guards";
import { json } from "@/server/http";
import { rechercherGroupes } from "@/server/ldap";

/**
 * GET /api/annuaire/groupes?q= : groupes de l'AD, pour choisir le groupe requis et celui
 * des super-administrateurs dans Paramètres → LDAP. Réservé aux super-administrateurs.
 */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user?.isSuperAdmin) return json([], 403);
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  if (q.length < 2) return json([]);
  return json(await rechercherGroupes(await getSettings(), q, 15));
}
