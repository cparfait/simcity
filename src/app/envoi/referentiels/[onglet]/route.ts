import {
  effacerSecret,
  enregistrerCircuit,
  enregistrerDemandes,
  enregistrerGabarits,
  enregistrerGeneral,
  enregistrerLdap,
  enregistrerSmtp,
  type Message,
  sousOnglet,
  testerLdap,
  testerSmtp,
} from "@/modules/parametres/server";
import { estOnglet, traiterOnglet } from "@/modules/referentiels/server";
import { flash } from "@/server/flash";
import type { CurrentUser } from "@/server/guards";
import { requireUser } from "@/server/guards";
import { pasTrouve, redirection, redirigerAvecMessage, traiterFormulaire } from "@/server/http";

const ACTIONS: Record<string, (form: FormData, user: CurrentUser) => Promise<Message[]>> = {
  general: enregistrerGeneral,
  smtp: enregistrerSmtp,
  smtp_test: (f) => testerSmtp(f),
  mail_tpl: enregistrerGabarits,
  demandes: (f) => enregistrerDemandes(f),
  circuit_save: (f) => enregistrerCircuit(f),
  circuit_delete: (f) => enregistrerCircuit(f),
  ldap: enregistrerLdap,
  ldap_test: (_f, u) => testerLdap(u),
  secret_purge: effacerSecret,
};

/** POST /referentiels/<onglet> : référentiels, comptes admin et paramètres. */
export async function POST(req: Request, { params }: { params: Promise<{ onglet: string }> }) {
  const { onglet } = await params;
  if (!estOnglet(onglet)) return pasTrouve();
  const user = await requireUser();
  const url = new URL(req.url);
  const retour =
    onglet === "parametres"
      ? `/referentiels/parametres?sub=${sousOnglet(url.searchParams.get("sub") ?? undefined, user.isSuperAdmin)}`
      : `/referentiels/${onglet}`;
  return traiterFormulaire(
    req,
    async (form) => {
      if (onglet === "parametres") {
        const fn = ACTIONS[String(form.get("_action") ?? "")];
        const messages = fn
          ? await fn(form, user)
          : [{ message: "Action inconnue.", categorie: "danger" as const }];
        for (const m of messages) await flash(m.message, m.categorie);
        return redirection(retour);
      }
      const r = await traiterOnglet(onglet, form, user);
      return redirigerAvecMessage(retour, r.message, r.categorie);
    },
    retour,
  );
}
