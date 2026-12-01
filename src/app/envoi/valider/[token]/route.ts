import { sansBalises } from "@/lib/formulaire";
import { viser } from "@/modules/demandes/server";
import { clientIp, redirection, redirigerAvecMessage, traiterFormulaire } from "@/server/http";

/** POST /valider/<jeton> : visa d'un valideur (sans session ; le jeton fait foi). */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const jeton = (await params).token.replace(/[^a-zA-Z0-9]/g, "");
  const page = `/valider/${jeton}`;
  return traiterFormulaire(
    req,
    async (form) => {
      const decision = form.get("decision") === "refuse" ? "refuse" : "approuve";
      const nom = sansBalises(String(form.get("validator_name") ?? ""))
        .trim()
        .slice(0, 200);
      const avis = sansBalises(String(form.get("avis") ?? ""))
        .trim()
        .slice(0, 4000);
      const erreur = await viser(jeton, decision, nom, avis, await clientIp());
      // Double soumission, circuit avancé : la page réaffiche l'état réel.
      return erreur ? redirigerAvecMessage(page, erreur, "danger") : redirection(page);
    },
    page,
  );
}
