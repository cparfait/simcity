import { cookies } from "next/headers";
import { analyserAdresses, empreinteCle, nouvelleCle } from "@/modules/api/lib";
import { ecrireReglage, reglagesApi } from "@/modules/api/server";
import { COOKIE_CLE } from "@/modules/api/vues";
import { requireUser } from "@/server/guards";
import { logHistory } from "@/server/historique";
import { redirigerAvecMessage, traiterFormulaire } from "@/server/http";

const RETOUR = "/referentiels/parametres?sub=api";

/**
 * POST /parametres-api : réglages de l'accès de chatIA (super-administrateurs). La clé
 * n'est jamais enregistrée : seule son empreinte l'est, la clé est montrée une fois.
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
      const act = String(form.get("_action") ?? "");
      if (act === "generate") {
        const cle = nouvelleCle();
        await ecrireReglage("api_chatia_key_hash", empreinteCle(cle));
        await ecrireReglage("api_chatia_key_hint", cle.slice(-4));
        await ecrireReglage(
          "api_chatia_key_date",
          new Date().toLocaleString("sv-SE", { timeZone: "Europe/Paris" }),
        );
        await ecrireReglage("api_chatia_key_by", user.username);
        (await cookies()).set(COOKIE_CLE, cle, {
          httpOnly: true,
          sameSite: "strict",
          path: "/",
          maxAge: 300,
        });
        await logHistory(
          "admin",
          0,
          `API chatIA : nouvelle clé générée (se termine par ${cle.slice(-4)})`,
          user.username,
        );
        return redirigerAvecMessage(
          RETOUR,
          "Nouvelle clé générée : copiez-la maintenant dans chatIA, elle ne sera plus affichée. L'ancienne clé ne fonctionne plus.",
        );
      }
      if (act === "revoke") {
        for (const k of [
          "api_chatia_key_hash",
          "api_chatia_key_hint",
          "api_chatia_key_date",
          "api_chatia_key_by",
        ]) {
          await ecrireReglage(k, "");
        }
        (await cookies()).delete(COOKIE_CLE);
        await logHistory("admin", 0, "API chatIA : clé révoquée", user.username);
        return redirigerAvecMessage(
          RETOUR,
          "Clé révoquée : chatIA ne peut plus interroger SimCity tant qu'une nouvelle clé n'est pas générée.",
        );
      }
      const [ips, refusees] = analyserAdresses(String(form.get("api_chatia_ip_allow") ?? ""));
      if (refusees.length) {
        return redirigerAvecMessage(
          RETOUR,
          `Adresses non reconnues (IP ou réseau CIDR attendu) : ${refusees.slice(0, 5).join(", ")}. Rien n'a été enregistré.`,
          "danger",
        );
      }
      const avant = await reglagesApi();
      const actif = form.get("api_chatia_enabled") !== null;
      const debit = Math.max(
        1,
        Math.min(1000, Number.parseInt(String(form.get("api_chatia_rate") ?? ""), 10) || 120),
      );
      const ids = form.get("api_chatia_identifiers") !== null;
      await ecrireReglage("api_chatia_enabled", actif ? "1" : "0");
      await ecrireReglage("api_chatia_rate", String(debit));
      await ecrireReglage("api_chatia_ip_allow", ips.join(", "));
      await ecrireReglage("api_chatia_identifiers", ids ? "1" : "0");
      const quoi = [
        ...(avant.enabled !== actif ? [actif ? "activée" : "désactivée"] : []),
        `${debit} appels/min`,
        ips.length ? `adresses : ${ips.join(", ")}` : "toutes adresses",
        `identifiants techniques ${ids ? "transmis" : "retenus"}`,
      ];
      await logHistory("admin", 0, `API chatIA : ${quoi.join(" ; ")}`, user.username);
      return redirigerAvecMessage(
        RETOUR,
        `Accès API enregistré.${actif && !avant.keyHash ? " Générez maintenant une clé pour chatIA." : ""}`,
      );
    },
    RETOUR,
  );
}
