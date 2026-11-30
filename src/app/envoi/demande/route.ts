import { cookies } from "next/headers";
import { COOKIE_SAISIE, deposer } from "@/modules/demandes/server";
import { redirection, traiterFormulaire } from "@/server/http";

/** POST /demande : dépôt d'une demande depuis le formulaire public (sans session). */
export async function POST(req: Request) {
  return traiterFormulaire(
    req,
    async (form) => {
      const r = await deposer(form);
      if (r.ok) {
        return redirection(`/demande?ok=${encodeURIComponent(r.numero)}&t=${r.suivi}`);
      }
      if ("robot" in r) return redirection("/demande");
      // Saisie rendue au formulaire. Un cookie dépasse rarement 4 Ko : au-delà, la
      // motivation est tronquée plutôt que la saisie perdue.
      let valeur = JSON.stringify({ erreur: r.erreur, valeurs: r.valeurs });
      if (valeur.length > 3500) {
        const motivation = r.valeurs.motivation ?? "";
        const exces = valeur.length - 3500;
        r.valeurs.motivation = motivation.slice(0, Math.max(0, motivation.length - exces));
        valeur = JSON.stringify({ erreur: r.erreur, valeurs: r.valeurs });
      }
      (await cookies()).set(COOKIE_SAISIE, valeur, {
        path: "/demande",
        maxAge: 120,
        sameSite: "lax",
        httpOnly: false, // effacé par demande.js une fois affiché
      });
      return redirection("/demande");
    },
    "/demande",
  );
}
