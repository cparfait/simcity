import { traiterDemande } from "@/modules/demandes/server";
import { requireUser } from "@/server/guards";
import { redirection, redirigerAvecMessage, traiterFormulaire } from "@/server/http";

/** POST /demandes : qualification, lancement du circuit et suite d'une demande. */
export async function POST(req: Request) {
  const user = await requireUser();
  return traiterFormulaire(
    req,
    async (form) => {
      const r = await traiterDemande(form, user);
      return r.message
        ? redirigerAvecMessage(r.vers, r.message, r.categorie ?? "success")
        : redirection(r.vers);
    },
    "/demandes",
  );
}
