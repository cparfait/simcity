import { ajouterPiece, attribuer } from "@/modules/agents/fiche";
import { requireUser } from "@/server/guards";
import { idDe, pasTrouve, redirigerAvecMessage, traiterFormulaire } from "@/server/http";

/** POST /utilisateurs/<id> : attribution rapide depuis la fiche, ajout d'une pièce jointe. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = idDe((await params).id);
  if (!id) return pasTrouve();
  const user = await requireUser();
  const fiche = `/utilisateurs/${id}`;
  return traiterFormulaire(
    req,
    async (form) => {
      const act = String(form.get("_action") ?? "");
      // Depuis la fenêtre des listes : retour dans le cadre, la fenêtre reste ouverte.
      const retour = form.get("_cadre") ? `/fiche/${id}` : fiche;
      if (act === "attachment") {
        const fichier = form.get("file");
        const r =
          fichier instanceof File
            ? await ajouterPiece(id, fichier)
            : { message: "Aucun fichier reçu.", categorie: "danger" as const };
        return redirigerAvecMessage(retour, r.message, r.categorie);
      }
      const r = await attribuer(id, form, user);
      return redirigerAvecMessage(retour, r.message, r.categorie);
    },
    fiche,
  );
}
