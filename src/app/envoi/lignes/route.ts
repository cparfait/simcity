import { ongletLignes, traiterLigne } from "@/modules/parc/lignes";
import { requireUser } from "@/server/guards";
import { redirigerAvecMessage, traiterFormulaire } from "@/server/http";

/** POST /lignes : ajout, modification, résiliation, restauration, changement de SIM, masse. */
export async function POST(req: Request) {
  const user = await requireUser();
  const retour = `/lignes?tab=${ongletLignes(new URL(req.url).searchParams.get("tab") ?? undefined)}`;
  return traiterFormulaire(
    req,
    async (form) => {
      const r = await traiterLigne(form, user);
      return redirigerAvecMessage(retour, r.message, r.categorie);
    },
    retour,
  );
}
