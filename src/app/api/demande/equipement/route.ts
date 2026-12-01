import { equipementHtml, trouverAgent } from "@/modules/demandes/server";
import { getCurrentUser } from "@/server/guards";
import { clientIp, json } from "@/server/http";
import { appelPublicAutorise } from "@/server/limite";

/**
 * GET /api/demande/equipement?email=&name= (port de ajax_request_equipment) : dotation
 * d'un bénéficiaire déjà connu, en version COMPACTE (un comptage, jamais le détail).
 * Révélée seulement sur correspondance exacte ; plafonnée par adresse, car l'annuaire
 * fournit justement les identités exactes.
 */
export async function GET(req: Request) {
  const connecte = Boolean(await getCurrentUser());
  if (!(await appelPublicAutorise("req_equip", await clientIp(), connecte))) {
    return json({ found: false }, 429);
  }
  const p = new URL(req.url).searchParams;
  const agent = await trouverAgent(p.get("email"), (p.get("name") ?? "").slice(0, 200));
  if (!agent) return json({ found: false });
  return json({
    found: true,
    name: `${agent.firstName ?? ""} ${agent.lastName ?? ""}`.trim(),
    html: await equipementHtml(agent.id, true),
  });
}
