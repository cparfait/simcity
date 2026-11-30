import { ongletMateriels, traiterMateriel } from "@/modules/parc/materiels";
import { requireUser } from "@/server/guards";
import { redirigerAvecMessage, traiterFormulaire } from "@/server/http";

/** POST /materiels : ajout, modification, archivage, restauration et actions en masse. */
export async function POST(req: Request) {
  const user = await requireUser();
  const retour = `/materiels?tab=${ongletMateriels(new URL(req.url).searchParams.get("tab") ?? undefined)}`;
  return traiterFormulaire(
    req,
    async (form) => {
      const r = await traiterMateriel(form, user);
      return redirigerAvecMessage(retour, r.message, r.categorie);
    },
    retour,
  );
}
