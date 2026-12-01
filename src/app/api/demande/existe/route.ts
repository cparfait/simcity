import { demandesOuvertes } from "@/modules/demandes/server";
import { getCurrentUser } from "@/server/guards";
import { clientIp, json } from "@/server/http";
import { appelPublicAutorise } from "@/server/limite";

/**
 * GET /api/demande/existe?email= (port de ajax_request_has) : nombre de demandes en
 * cours liées à une adresse, sans aucun détail (le détail part par e-mail). Ce compte
 * confirme qu'une adresse est connue de l'outil : il est plafonné lui aussi.
 */
export async function GET(req: Request) {
  const connecte = Boolean(await getCurrentUser());
  if (!(await appelPublicAutorise("req_has", await clientIp(), connecte))) {
    return json({ count: 0 }, 429);
  }
  const email = new URL(req.url).searchParams.get("email");
  return json({ count: (await demandesOuvertes(email)).length });
}
