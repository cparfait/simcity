import { ajoutRapide } from "@/modules/referentiels/ajout-rapide";
import { getCurrentUser } from "@/server/guards";
import { json, verifierCsrf } from "@/server/http";

/**
 * POST /api/ajout-rapide (JSON) : crée un service, un modèle, un forfait, un opérateur,
 * un compte de facturation ou un agent depuis le « + » d'un formulaire (port de
 * ajax_quickadd). Réponse { ok, id, label } ou { ok: false, error }.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return json({ ok: false, error: "Non authentifié" }, 403);
  if (!(await verifierCsrf(req))) {
    return json({ ok: false, error: "Session expirée, rechargez la page." }, 400);
  }
  let corps: Record<string, unknown>;
  try {
    corps = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "Requête invalide." }, 400);
  }
  const r = await ajoutRapide(corps, user.username);
  return json(r, r.ok ? 200 : 422);
}
