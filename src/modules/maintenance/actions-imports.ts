/**
 * Actions des imports de la maintenance (port des entités `import` et `parc`) : analyse
 * (le fichier est mis de côté), confirmation (n'écrit que ce qui a été montré), abandon.
 */
import { createHash } from "node:crypto";
import {
  abandonner,
  appliquerParc,
  enAttente,
  importerCsv,
  mettreDeCote,
} from "@/modules/maintenance/imports";
import { analyserParc } from "@/modules/maintenance/lecture";
import { purger, type Resultat } from "@/modules/maintenance/server";
import type { CurrentUser } from "@/server/guards";
import { logHistory } from "@/server/historique";
import { sauvegarder } from "@/server/sauvegarde";

const RETOUR = "/referentiels/parametres?sub=maintenance";
export type ResultatImport = Resultat & { vers?: string };
const ko = (message: string): ResultatImport => ({ message, categorie: "danger" });

async function octetsDe(f: FormDataEntryValue | null, max: number): Promise<Uint8Array | string> {
  if (!(f instanceof File) || f.size === 0)
    return "Aucun fichier reçu (ou téléversement interrompu).";
  if (f.size > max) return `Fichier trop volumineux (max ${Math.round(max / 1048576)} Mo).`;
  return new Uint8Array(await f.arrayBuffer());
}

export async function actionImport(
  act: string,
  form: FormData,
  user: CurrentUser,
): Promise<ResultatImport> {
  const champ = (k: string) => String(form.get(k) ?? "");

  // ── CSV d'inventaire ──
  if (act === "import_cancel") {
    await abandonner("import");
    return { message: "Importation annulée — aucune donnée modifiée.", categorie: "success" };
  }
  if (act === "import_preview") {
    const purge = champ("truncate") !== "";
    if (purge && champ("confirm_purge") !== "PURGER") {
      return ko("Tapez PURGER dans le champ de confirmation pour activer la purge.");
    }
    const f = form.get("file_data");
    const o = await octetsDe(f, 10 * 1024 * 1024);
    if (typeof o === "string") return ko(o);
    if (o.slice(0, 4096).includes(0))
      return ko("Type de fichier non autorisé. Envoyez un fichier CSV.");
    await mettreDeCote("import", o, f instanceof File ? f.name : "import.csv", { purge });
    return {
      message: "Fichier analysé : vérifiez le contrôle ci-dessous avant de confirmer.",
      categorie: "success",
      vers: `${RETOUR}#import-review`,
    };
  }
  if (act === "import_run") {
    const p = await enAttente("import");
    if (!p) return ko("Fichier d'import introuvable — relancez l'analyse du CSV.");
    if (champ("pend_sha1") !== p.attente.sha1) {
      return ko("Le fichier analysé a changé depuis cet écran de contrôle — relancez l'analyse.");
    }
    const purge = Boolean(p.attente.purge);
    const carte = new Map<string, number>();
    if (!purge) {
      for (const [k, v] of form.entries()) {
        const m = /^agent_map\[(.+)\]$/.exec(k);
        const id = Number.parseInt(String(v), 10);
        if (m && id > 0) carte.set(m[1].toLocaleLowerCase("fr-FR"), id);
      }
    }
    let securite = "";
    if (purge) {
      // Filet promis par l'écran : sans sauvegarde, pas de purge.
      try {
        securite = (await sauvegarder()).dump;
      } catch (e) {
        return ko(
          `Purge annulée : la sauvegarde de sécurité n'a pas pu être créée (${e instanceof Error ? e.message : String(e)}). Aucune donnée supprimée.`,
        );
      }
      await purger();
    }
    try {
      const s = await importerCsv(p.octets, carte);
      let resume = `${s.lines} ligne(s), ${s.devices} matériel(s), ${s.agents} utilisateur(s), ${s.services} service(s), ${s.models} modèle(s), ${s.plans} forfait(s), ${s.operators} opérateur(s), ${s.billings} compte(s) de facturation`;
      if (carte.size) resume += `, ${carte.size} rapprochement(s) d'utilisateur`;
      await logHistory(
        "admin",
        0,
        `${purge ? `Purge de la base puis import CSV (${p.attente.nom}) : ` : `Import CSV (${p.attente.nom}) : `}${resume}`,
        user.username,
      );
      return {
        message: `${purge ? `Base purgée${securite ? ` (sauvegarde de sécurité : ${securite})` : ""}, puis import terminé — ` : "Import terminé — "}${resume}.`,
        categorie: "success",
      };
    } catch (e) {
      console.error("[import CSV]", e);
      return ko("L'importation a échoué. Les lignes déjà traitées ont été conservées.");
    } finally {
      await abandonner("import");
    }
  }

  // ── Export de parc SFR ──
  if (act === "parc_cancel") {
    await abandonner("parc");
    return { message: "Contrôle abandonné — aucune donnée modifiée.", categorie: "success" };
  }
  if (act === "parc_preview") {
    const f = form.get("file_data");
    const o = await octetsDe(f, 15 * 1024 * 1024);
    if (typeof o === "string") return ko(o);
    if (!(o[0] === 0x50 && o[1] === 0x4b && o[2] === 0x03 && o[3] === 0x04)) {
      return ko(
        "Ce fichier n'est pas un classeur .xlsx (export « État de parc » de l'espace client SFR).",
      );
    }
    let analyse: ReturnType<typeof analyserParc>;
    try {
      analyse = analyserParc(Buffer.from(o));
    } catch (e) {
      return ko(`Lecture impossible : ${e instanceof Error ? e.message : String(e)}`);
    }
    await mettreDeCote("parc", o, f instanceof File ? f.name : "parc.xlsx", {
      nb: analyse.records.length,
    });
    if (analyse.tronque) {
      return {
        message:
          "Attention : classeur tronqué à 20 000 lignes — les lignes au-delà passeraient pour « absentes du fichier ». Scindez l'export avant d'appliquer quoi que ce soit.",
        categorie: "warning",
        vers: `${RETOUR}#parc-review`,
      };
    }
    return {
      message: "Export analysé : consultez le contrôle ci-dessous.",
      categorie: "success",
      vers: `${RETOUR}#parc-review`,
    };
  }
  if (act === "parc_run") {
    const p = await enAttente("parc");
    if (!p) return ko("Fichier introuvable — relancez l'analyse de l'export.");
    if (
      champ("pend_sha1") !== createHash("sha1").update(p.octets).digest("hex") ||
      champ("pend_sha1") !== p.attente.sha1
    ) {
      return ko("Le fichier analysé a changé depuis cet écran de contrôle — relancez l'analyse.");
    }
    const o = {
      billing: champ("apply_billing") !== "",
      plan: champ("apply_plan") !== "",
      status: champ("apply_status") !== "",
      iccid: champ("apply_iccid") !== "",
      codes: champ("apply_codes") !== "",
      create: champ("apply_create") !== "",
    };
    if (!Object.values(o).some(Boolean)) {
      return {
        ...ko("Aucun poste coché — rien à mettre à jour. Le contrôle reste consultable."),
        vers: `${RETOUR}#parc-review`,
      };
    }
    try {
      const f = await appliquerParc(analyserParc(Buffer.from(p.octets)).records, o);
      const parties = [
        f.created ? `${f.created} ligne(s) créée(s)` : "",
        f.billing ? `${f.billing} compte(s) de facturation rattaché(s)` : "",
        f.plan ? `${f.plan} forfait(s) corrigé(s)` : "",
        f.status ? `${f.status} statut(s) aligné(s)` : "",
        f.iccid ? `${f.iccid} ICCID complété(s)` : "",
        f.codes ? `${f.codes} ligne(s) avec codes SIM mis à jour` : "",
        f.accounts ? `${f.accounts} compte(s) créé(s) au référentiel` : "",
        f.plans ? `${f.plans} forfait(s) créé(s) au référentiel` : "",
      ].filter(Boolean);
      const txt = parties.length ? parties.join(", ") : "aucune différence à appliquer";
      // Décompte seulement : les codes SIM ne sortent jamais dans un journal.
      await logHistory("admin", 0, `Import depuis SFR (${p.attente.nom}) : ${txt}`, user.username);
      return { message: `Mise à jour depuis l'export SFR — ${txt}.`, categorie: "success" };
    } catch (e) {
      console.error("[import SFR]", e);
      return ko("La mise à jour a échoué (aucune modification enregistrée).");
    } finally {
      await abandonner("parc");
    }
  }
  return ko("Action inconnue.");
}
