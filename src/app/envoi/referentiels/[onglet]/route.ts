import { estOnglet, traiterOnglet } from "@/modules/referentiels/server";
import { requireUser } from "@/server/guards";
import { pasTrouve, redirigerAvecMessage, traiterFormulaire } from "@/server/http";

/** POST /referentiels/<onglet> : ajout, modification et actions des référentiels. */
export async function POST(req: Request, { params }: { params: Promise<{ onglet: string }> }) {
  const { onglet } = await params;
  if (!estOnglet(onglet)) return pasTrouve();
  const user = await requireUser();
  const retour = `/referentiels/${onglet}`;
  return traiterFormulaire(
    req,
    async (form) => {
      const r = await traiterOnglet(onglet, form, user);
      return redirigerAvecMessage(retour, r.message, r.categorie);
    },
    retour,
  );
}
