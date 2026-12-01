import { cookies } from "next/headers";
import { ScriptsApres } from "@/components/scripts-apres";
import { contexte, type Params } from "@/modules/facturation/donnees";
import type { CompteRendu } from "@/modules/facturation/import";
import { Alertes } from "@/modules/facturation/vues/alertes";
import { AucuneFacture, type Onglet, OngletsFacturation } from "@/modules/facturation/vues/commun";
import { Conso } from "@/modules/facturation/vues/conso";
import { Factures } from "@/modules/facturation/vues/factures";
import { Rapprochement } from "@/modules/facturation/vues/rapprochement";
import { TableauFacturation } from "@/modules/facturation/vues/tableau";
import { contextePage } from "@/server/page";

export const metadata = { title: "Facturation / Contrôle – SimCity" };

const ONGLETS: Onglet[] = ["dash", "import", "conso", "alerts", "reconcile"];

/** Compte rendu du dernier dépôt (cookie posé par l'import, affiché une fois). */
async function rapportDepot(): Promise<CompteRendu[] | null> {
  const brut = (await cookies()).get("simcity_rapport_factures")?.value;
  if (!brut) return null;
  try {
    const v = JSON.parse(brut);
    return Array.isArray(v) ? (v as CompteRendu[]) : null;
  } catch {
    return null;
  }
}

/** Facturation / Contrôle (port de ?page=invoices). */
export default async function Facturation({ searchParams }: { searchParams: Promise<Params> }) {
  const { user, csrf } = await contextePage();
  const sp = await searchParams;
  const tab = ONGLETS.includes(sp.tab as Onglet) ? (sp.tab as Onglet) : "dash";
  const ctx = await contexte(sp);
  const sansDonnees = !ctx.mois.length && tab !== "import";

  return (
    <>
      <OngletsFacturation ctx={ctx} tab={tab} />
      {sansDonnees ? <AucuneFacture ctx={ctx} tab={tab} /> : null}
      {tab === "import" ? (
        <Factures ctx={ctx} user={user} csrf={csrf} rapport={await rapportDepot()} />
      ) : null}
      {!sansDonnees && tab === "dash" ? <TableauFacturation ctx={ctx} top={sp.top} /> : null}
      {!sansDonnees && tab === "conso" ? <Conso ctx={ctx} sp={sp} /> : null}
      {!sansDonnees && tab === "alerts" ? (
        <Alertes ctx={ctx} type={sp.type ?? ""} user={user} csrf={csrf} />
      ) : null}
      {!sansDonnees && tab === "reconcile" ? (
        <Rapprochement ctx={ctx} filtre={sp.status ?? ""} />
      ) : null}
      <ScriptsApres srcs={["/vendor/chart.umd.min.js", "/js/facturation.js"]} />
    </>
  );
}
