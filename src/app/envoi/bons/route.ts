import { entierOuNull, texte } from "@/lib/formulaire";
import {
  annulerEnAttente,
  envoyerLien,
  genererRemise,
  genererRestitution,
  type Issue,
} from "@/modules/bons/server";
import { requireUser } from "@/server/guards";
import { redirection, redirigerAvecMessage, traiterFormulaire } from "@/server/http";

function ids(form: FormData, cle: string): number[] {
  return form
    .getAll(cle)
    .map((v) => Number.parseInt(String(v), 10))
    .filter((n) => Number.isInteger(n) && n > 0);
}

/** POST /bons : génération des bons, annulation des bons en attente, envoi du lien. */
export async function POST(req: Request) {
  const user = await requireUser();
  return traiterFormulaire(
    req,
    async (form) => {
      const act = texte(form, "_action");
      const agentId = entierOuNull(form, "agent_id") ?? 0;
      const selection = { materiels: ids(form, "ret_devices[]"), lignes: ids(form, "ret_lines[]") };
      let r: Issue;
      if (act === "generate_remise") {
        r = await genererRemise(agentId, texte(form, "items_selection") ? selection : null, user);
      } else if (act === "generate_restitution") {
        r = await genererRestitution(agentId, texte(form, "ret_all") ? "tout" : selection, user);
      } else if (act === "cancel_pending") {
        r = await annulerEnAttente(agentId, user);
      } else if (act === "send_mail") {
        r = await envoyerLien(entierOuNull(form, "bon_id") ?? 0, user);
      } else {
        r = { vers: "/bons", message: "Action inconnue.", categorie: "danger" };
      }
      // Action lancée depuis la fiche affichée dans la fenêtre : on y revient.
      if (form.get("_cadre") && r.vers.startsWith("/utilisateurs/")) {
        r = { ...r, vers: r.vers.replace("/utilisateurs/", "/fiche/") };
      }
      return r.message
        ? redirigerAvecMessage(r.vers, r.message, r.categorie ?? "success")
        : redirection(r.vers);
    },
    "/bons",
  );
}
