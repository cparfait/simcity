import { traiterAgent } from "@/modules/agents/server";
import { requireUser } from "@/server/guards";
import { redirigerAvecMessage, traiterFormulaire } from "@/server/http";

/** POST /utilisateurs : ajout, modification, archivage (départ) et restauration d'un agent. */
export async function POST(req: Request) {
  const user = await requireUser();
  const retour =
    new URL(req.url).searchParams.get("arch") === "1" ? "/utilisateurs?arch=1" : "/utilisateurs";
  return traiterFormulaire(
    req,
    async (form) => {
      const r = await traiterAgent(form, user);
      return redirigerAvecMessage(retour, r.message, r.categorie);
    },
    retour,
  );
}
