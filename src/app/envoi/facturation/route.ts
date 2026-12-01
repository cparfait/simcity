import { cookies } from "next/headers";
import {
  enregistrerSeuils,
  importerFactures,
  reanalyser,
  supprimerFacture,
} from "@/modules/facturation/import";
import { requireUser } from "@/server/guards";
import { redirigerAvecMessage, traiterFormulaire } from "@/server/http";

/**
 * POST /envoi/facturation : import, suppression, ré-analyse, seuils d'alerte. Réservé aux
 * super-administrateurs (une facture mensuelle verse la liste nominative du parc).
 * Route exclue du middleware : un dépôt groupé de PDF dépasse les 10 Mo qu'il laisse passer.
 */
export async function POST(req: Request) {
  const user = await requireUser();
  return traiterFormulaire(
    req,
    async (form) => {
      const act = String(form.get("_action") ?? "");
      if (!user.isSuperAdmin) {
        return redirigerAvecMessage("/facturation", "Réservé aux super-administrateurs.", "danger");
      }
      if (act === "upload") {
        const fichiers = form
          .getAll("file_data[]")
          .filter((f): f is File => f instanceof File && f.size > 0);
        if (!fichiers.length) {
          return redirigerAvecMessage("/facturation?tab=import", "Aucun fichier reçu.", "danger");
        }
        const r = await importerFactures(fichiers, user);
        // Compte rendu affiché une fois sur l'onglet Factures (effacé par facturation.js).
        const compact = r.rapport.slice(0, 60).map((x) => ({
          ...x,
          file: x.file.slice(0, 80),
          message: x.message ? x.message.slice(0, 160) : x.message,
        }));
        let valeur = JSON.stringify(compact);
        while (valeur.length > 3800 && compact.length > 1) {
          compact.pop();
          valeur = JSON.stringify(compact);
        }
        (await cookies()).set("simcity_rapport_factures", valeur, {
          path: "/facturation",
          maxAge: 300,
          sameSite: "lax",
          httpOnly: false,
        });
        return redirigerAvecMessage("/facturation?tab=import", r.message, r.categorie);
      }
      if (act === "delete") {
        const id = Number.parseInt(String(form.get("_id") ?? ""), 10);
        const n = Number.isInteger(id) ? await supprimerFacture(id, user) : null;
        return n
          ? redirigerAvecMessage(
              "/facturation?tab=import",
              `Facture ${n} supprimée (avec son détail).`,
            )
          : redirigerAvecMessage("/facturation?tab=import", "Facture introuvable.", "danger");
      }
      if (act === "reparse") {
        const { ok, erreurs } = await reanalyser(user);
        let msg = `${ok} facture(s) ré-analysée(s) avec le parseur courant`;
        if (erreurs.length)
          msg += ` — ${erreurs.length} échec(s) : ${erreurs.slice(0, 3).join(" · ")}`;
        return redirigerAvecMessage(
          "/facturation?tab=import",
          `${msg}.`,
          erreurs.length && !ok ? "danger" : "success",
        );
      }
      if (act === "thresholds") {
        await enregistrerSeuils(form);
        return redirigerAvecMessage("/facturation?tab=alerts", "Seuils d'alerte enregistrés.");
      }
      return redirigerAvecMessage("/facturation", "Action inconnue.", "danger");
    },
    "/facturation",
  );
}
