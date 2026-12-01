/** Éléments communs aux onglets de la Facturation. */
import type { Contexte } from "@/modules/facturation/donnees";
import * as F from "@/modules/facturation/format";

export type Onglet = "dash" | "import" | "conso" | "alerts" | "reconcile";

/** Lien vers un onglet en gardant la période et le compte. */
export function lien(
  ctx: Contexte,
  tab: Onglet,
  extra: Record<string, string | number> = {},
): string {
  const q = new URLSearchParams(ctx.qs);
  q.set("tab", tab);
  for (const [k, v] of Object.entries(extra)) q.set(k, String(v));
  return `/facturation?${q.toString()}`;
}

export function OngletsFacturation({ ctx, tab }: { ctx: Contexte; tab: Onglet }) {
  const o = (t: Onglet, icone: string, libelle: string, badge?: number, sansPeriode = false) => (
    <a
      href={sansPeriode ? `/facturation?tab=${t}` : lien(ctx, t)}
      className={`tab-btn ${tab === t ? "active" : ""}`}
    >
      <i className={`bi ${icone}`} /> {libelle}
      {badge ? (
        <>
          {" "}
          <span className="badge badge-danger badge-onglet">{badge}</span>
        </>
      ) : null}
    </a>
  );
  return (
    <div className="onglets">
      {o("dash", "bi-graph-up", "Tableau de bord")}
      {o("import", "bi-cloud-upload", "Factures", undefined, true)}
      {o("conso", "bi-bar-chart-line", "Consommations")}
      {o("alerts", "bi-bell", "Alertes", ctx.nbAlertes)}
      {o("reconcile", "bi-person-check", "Rapprochement des noms")}
    </div>
  );
}

/** Barre de filtres commune : période (de / à) et compte de facturation. */
export function Periode({
  ctx,
  tab,
  extra = {},
}: {
  ctx: Contexte;
  tab: Onglet;
  extra?: Record<string, string>;
}) {
  const asc = [...ctx.mois].reverse();
  const modifie = ctx.de !== ctx.premier || ctx.a !== ctx.dernier || ctx.acct !== "";
  const tout = new URLSearchParams({
    ...extra,
    tab,
    from: ctx.premier ?? "",
    to: ctx.dernier ?? "",
  });
  return (
    <form method="get" action="/facturation" className="barre-periode">
      <input type="hidden" name="tab" value={tab} />
      {Object.entries(extra).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <label htmlFor="per-from">Période — de</label>
      <select name="from" id="per-from" defaultValue={ctx.de ?? ""} data-soumettre>
        {asc.map((mk) => (
          <option key={mk} value={mk}>
            {F.mois(mk)}
          </option>
        ))}
      </select>
      <label htmlFor="per-to">à</label>
      <select name="to" id="per-to" defaultValue={ctx.a ?? ""} data-soumettre>
        {asc.map((mk) => (
          <option key={mk} value={mk}>
            {F.mois(mk)}
          </option>
        ))}
      </select>
      {ctx.comptes.size > 1 ? (
        <>
          <label htmlFor="per-acct" className="marge-g">
            Compte de facturation
          </label>
          <select name="acct" id="per-acct" defaultValue={ctx.acct} data-soumettre>
            <option value="">Tous les comptes</option>
            {[...ctx.comptes.keys()].map((a) => (
              <option key={a} value={a}>
                {ctx.lblCompte(a)}
              </option>
            ))}
          </select>
        </>
      ) : null}
      {modifie ? (
        <a
          href={`/facturation?${tout.toString()}`}
          className="muted petit nowrap"
          title="Tout l'historique, tous les comptes"
        >
          <i className="bi bi-arrows-angle-expand" /> tout réinitialiser
        </a>
      ) : null}
    </form>
  );
}

/** Aucune facture avec détail par ligne (pour le compte retenu). */
export function AucuneFacture({ ctx, tab }: { ctx: Contexte; tab: Onglet }) {
  return (
    <div className="card vide-facturation">
      <div className="vide-icone">
        <i className="bi bi-filetype-pdf txt-primary" />
      </div>
      {ctx.acct ? (
        <>
          <p>
            Aucune facture avec détail par ligne pour le compte <strong>{ctx.acctLabel}</strong>.
            Les autres comptes ont peut-être des factures importées.
          </p>
          <a href={`/facturation?tab=${tab}`} className="btn-secondary sans-soulignement">
            <i className="bi bi-arrows-angle-expand" /> Voir tous les comptes
          </a>
        </>
      ) : (
        <>
          <p>
            Aucune facture avec détail par ligne n'est encore importée. Déposez vos factures
            mensuelles PDF de l'opérateur (type <code>9A…</code>) — y compris les mois passés pour
            construire l'historique.
          </p>
          <a href="/facturation?tab=import" className="btn-primary sans-soulignement">
            <i className="bi bi-cloud-upload" /> Importer des factures
          </a>
        </>
      )}
    </div>
  );
}

/** Accordéon replié / déplié (details.acc de l'application PHP). */
export function Accordeon({
  icone,
  titre,
  indice,
  ouvert,
  flush,
  id,
  children,
}: {
  icone: string;
  titre: string;
  indice?: React.ReactNode;
  ouvert?: boolean;
  flush?: boolean;
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <details className="acc" open={ouvert} id={id}>
      <summary>
        <i className={`bi ${icone}`} /> {titre}
        {indice ? <span className="acc-hint">{indice}</span> : null}
        <i className="bi bi-chevron-down acc-chev" />
      </summary>
      <div className={`acc-body${flush ? " flush" : ""}`}>{children}</div>
    </details>
  );
}

export function Numero({ ctx, phone }: { ctx: Contexte; phone: string }) {
  return (
    <a href={lien(ctx, "conso", { line: phone })} className="mono nowrap">
      {phone.replace(/(\d{2})(?=\d)/g, "$1 ")}
    </a>
  );
}
