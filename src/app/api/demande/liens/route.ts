import { envoyerLiensSuivi } from "@/modules/demandes/server";
import { json, lireFormulaire, verifierCsrf } from "@/server/http";

/**
 * POST /api/demande/liens (port de ajax_request_send_links) : envoie à l'adresse saisie
 * ses liens de suivi. Réponse volontairement neutre ; au plus un envoi par adresse
 * toutes les 5 minutes.
 */
export async function POST(req: Request) {
  const form = await lireFormulaire(req);
  if (!(await verifierCsrf(req, form))) return json({ ok: false }, 400);
  await envoyerLiensSuivi(String(form?.get("email") ?? "").slice(0, 150));
  return json({ ok: true });
}
