import { rechercheGlobale } from "@/modules/tableau/server";
import { getCurrentUser } from "@/server/guards";
import { json } from "@/server/http";

/** GET /api/recherche?q= (port de ajax_global_search) : réservé aux comptes connectés. */
export async function GET(req: Request) {
  if (!(await getCurrentUser())) return json([], 401);
  return json(await rechercheGlobale(new URL(req.url).searchParams.get("q") ?? ""));
}
