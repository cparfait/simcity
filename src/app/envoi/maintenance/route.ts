import { randomBytes } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { actionImport } from "@/modules/maintenance/actions-imports";
import {
  creerSauvegarde,
  type Resultat,
  reinitialiser,
  restaurer,
  supprimerOrphelins,
  supprimerSauvegarde,
  viderDonnees,
} from "@/modules/maintenance/server";
import { requireUser } from "@/server/guards";
import { redirigerAvecMessage, traiterFormulaire } from "@/server/http";

const RETOUR = "/referentiels/parametres?sub=maintenance";
const TAILLE_MAX = 50 * 1024 * 1024;

/** Copie temporaire d'un fichier envoyé ; null s'il est absent. */
async function temporaire(f: FormDataEntryValue | null, suffixe: string): Promise<string | null> {
  if (!(f instanceof File) || f.size === 0) return null;
  if (f.size > TAILLE_MAX) throw new Error("Fichier trop volumineux (max 50 Mo).");
  const p = path.join(tmpdir(), `simcity-${randomBytes(8).toString("hex")}${suffixe}`);
  await writeFile(p, new Uint8Array(await f.arrayBuffer()));
  return p;
}

/**
 * POST /envoi/maintenance : sauvegardes, restauration, orphelins, vidage, réinitialisation.
 * Super-administrateurs seulement. Route exclue du middleware (dump envoyé > 10 Mo).
 */
export async function POST(req: Request) {
  const user = await requireUser();
  return traiterFormulaire(
    req,
    async (form) => {
      if (!user.isSuperAdmin) {
        return redirigerAvecMessage(
          RETOUR,
          "Accès refusé — réservé aux super-administrateurs.",
          "danger",
        );
      }
      // Dernière valeur : un bouton « Annuler » nommé _action suit le champ caché.
      const act = String(form.getAll("_action").at(-1) ?? "");
      if (act.startsWith("import_") || act.startsWith("parc_")) {
        const ri = await actionImport(act, form, user);
        return redirigerAvecMessage(ri.vers ?? RETOUR, ri.message, ri.categorie);
      }
      const champ = (k: string) => String(form.get(k) ?? "");
      let r: Resultat;
      if (act === "backup_run") r = await creerSauvegarde(user);
      else if (act === "backup_delete") r = await supprimerSauvegarde(champ("file"), user);
      else if (act === "orphans")
        r = await supprimerOrphelins(form.getAll("orphan[]").map(String), user);
      else if (act === "backup_restore") {
        if (champ("confirm_word") !== "RESTAURER") {
          r = { message: "Mot de confirmation incorrect (tapez RESTAURER).", categorie: "danger" };
        } else {
          const avecFichiers = champ("restore_files") !== "";
          const stockee = champ("file");
          if (stockee) r = await restaurer({ stockee }, avecFichiers, user);
          else {
            const envoye = form.get("dump_file");
            let dump: string | null = null;
            let archive: string | null = null;
            try {
              dump = await temporaire(envoye, ".dump");
              archive = avecFichiers
                ? await temporaire(form.get("files_archive"), ".tar.gz")
                : null;
              r = dump
                ? await restaurer(
                    {
                      dump,
                      archive,
                      libelle: envoye instanceof File ? envoye.name : "fichier envoyé",
                    },
                    avecFichiers,
                    user,
                  )
                : {
                    message:
                      "Aucune sauvegarde valide fournie (sélectionnez un fichier stocké ou envoyez un .dump).",
                    categorie: "danger",
                  };
            } catch (e) {
              r = { message: e instanceof Error ? e.message : String(e), categorie: "danger" };
            } finally {
              if (dump) await rm(dump, { force: true });
              if (archive) await rm(archive, { force: true });
            }
          }
        }
      } else if (act === "wipe") {
        r =
          champ("confirm_wipe") !== "VIDER"
            ? {
                message: "Tapez VIDER dans le champ de confirmation pour lancer l'opération.",
                categorie: "danger",
              }
            : await viderDonnees(champ("keep_refs") !== "", user);
      } else if (act === "db_reset") {
        r =
          champ("confirm_word") !== "SUPPRIMER"
            ? { message: "Mot de confirmation incorrect.", categorie: "danger" }
            : await reinitialiser(user);
      } else r = { message: "Action inconnue.", categorie: "danger" };
      return redirigerAvecMessage(RETOUR, r.message, r.categorie);
    },
    RETOUR,
  );
}
