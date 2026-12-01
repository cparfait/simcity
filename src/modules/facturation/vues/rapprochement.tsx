/** Onglet « Rapprochement des noms » : facture du mois ↔ référentiel (port de tab=reconcile). */
import { formatPhone } from "@/lib/format";
import { memesNoms, nomTrouveDans } from "@/modules/facturation/analyse";
import type { Contexte, RefLigne } from "@/modules/facturation/donnees";
import * as F from "@/modules/facturation/format";
import { lien, Periode } from "@/modules/facturation/vues/commun";

const STATUTS = {
  ok: ["OK — noms concordants", "badge-success", "bi-check-circle"],
  neutral: ["Ligne de service / sans agent", "badge-muted", "bi-dash-circle"],
  diff: ["Nom différent SFR ↔ SimCity", "badge-warning", "bi-exclamation-triangle"],
  unknown_app: ["Facturée mais inconnue de SimCity", "badge-danger", "bi-question-circle"],
  archived_app: ["Facturée mais archivée dans SimCity", "badge-danger", "bi-archive"],
  missing_inv: ["Dans SimCity mais absente de la facture", "badge-info", "bi-eye-slash"],
} as const;
type Statut = keyof typeof STATUTS;

type Ligne = {
  phone: string;
  sfr: string | null;
  plan: string | null;
  ht: number | null;
  app: RefLigne | undefined;
  statut: Statut;
};

/** Le libellé SFR désigne-t-il le titulaire du référentiel ? */
export function concordance(sfr: string, nom: string, prenom: string): boolean {
  return memesNoms(sfr, `${nom} ${prenom}`.trim()) || nomTrouveDans(sfr, nom, prenom);
}

export function Rapprochement({ ctx, filtre }: { ctx: Contexte; filtre: string }) {
  const mois = ctx.a ?? "";
  const facturees = ctx.toutes
    .filter((l) => l.monthKey === mois)
    .sort((a, b) => a.phoneNumber.localeCompare(b.phoneNumber));
  const vus = new Set<string>();
  const lignes: Ligne[] = [];
  for (const fl of facturees) {
    vus.add(fl.phoneNumber);
    const app = ctx.ref.get(fl.phoneNumber);
    const sfr = (fl.sfrUser ?? "").trim();
    const generique = /^(Autr|AUTRE)/i.test(sfr);
    const sansAgent = app ? `${app.ln}${app.fn}`.trim() === "" : true;
    let statut: Statut;
    if (!app) statut = "unknown_app";
    else if (app.archived) statut = "archived_app";
    else if (generique || sansAgent) statut = generique && sansAgent ? "ok" : "neutral";
    else statut = concordance(sfr, app.ln, app.fn) ? "ok" : "diff";
    lignes.push({
      phone: fl.phoneNumber,
      sfr: fl.sfrUser,
      plan: fl.planName,
      ht: Number(fl.totalHt),
      app,
      statut,
    });
  }
  // Lignes actives absentes de la facture (hors résiliées, stock, suspendues, SIM vierges).
  let masquees = 0;
  for (const [ph, app] of ctx.ref) {
    if (vus.has(ph) || app.archived) continue;
    if (["Resiliated", "Stock", "Suspended"].includes(app.status ?? "")) continue;
    if (app.simVierge) continue;
    if (ctx.acct && app.acct !== ctx.acct) {
      masquees++;
      continue;
    }
    lignes.push({ phone: ph, sfr: null, plan: null, ht: null, app, statut: "missing_inv" });
  }
  const comptes = Object.fromEntries(Object.keys(STATUTS).map((k) => [k, 0])) as Record<
    Statut,
    number
  >;
  for (const l of lignes) comptes[l.statut]++;
  const f = filtre in STATUTS ? (filtre as Statut) : "";
  const visibles = lignes.filter((l) => !f || l.statut === f);

  return (
    <>
      <Periode ctx={ctx} tab="reconcile" extra={f ? { status: f } : {}} />
      <p className="muted petit note-compte">
        Rapprochement de la facture de <strong>{F.mois(mois)}</strong> (mois d'arrivée de la
        période), compte <strong>{ctx.acctLabel}</strong>, avec le référentiel SimCity.
        {masquees ? (
          <>
            <br />
            <i className="bi bi-info-circle" /> {masquees} ligne(s) SimCity ne sont pas rattachées à
            ce compte de facturation dans le référentiel : elles ne sont pas comparables et restent
            masquées.
          </>
        ) : null}
      </p>
      <div className="filtres-badges">
        <a
          href={lien(ctx, "reconcile")}
          className={`badge ${f === "" ? "badge-info" : "badge-muted"}`}
        >
          Tout ({lignes.length})
        </a>
        {(Object.keys(STATUTS) as Statut[])
          .filter((k) => comptes[k])
          .map((k) => (
            <a
              key={k}
              href={lien(ctx, "reconcile", { status: k })}
              className={`badge ${f === k ? STATUTS[k][1] : "badge-muted"}`}
            >
              {STATUTS[k][0]} ({comptes[k]})
            </a>
          ))}
      </div>
      <div className="search-bar-wrap">
        <div className="search-bar">
          <span className="search-bar-icon">
            <i className="bi bi-search" />
          </span>
          <input
            type="text"
            placeholder="Filtrer par numéro, nom..."
            data-table-search="tbody-rec"
            data-count="count-rec"
          />
        </div>
        <div className="search-count" id="count-rec" />
      </div>
      <div className="card defilement-x">
        <table className="data-table">
          <thead>
            <tr>
              <th>Ligne</th>
              <th>Nom sur la facture (SFR)</th>
              <th>Utilisateur SimCity</th>
              <th>Service</th>
              <th>Forfait facturé</th>
              <th>HT mois</th>
              <th>Statut</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="tbody-rec">
            {!visibles.length ? (
              <tr>
                <td colSpan={8} className="empty-cell">
                  Aucune ligne pour ce filtre
                </td>
              </tr>
            ) : null}
            {visibles.map((r) => {
              const [lbl, cls, ico] = STATUTS[r.statut];
              const app = r.app;
              const nom = app ? `${app.ln} ${app.fn}`.trim() : "";
              return (
                <tr key={`${r.statut}-${r.phone}`}>
                  <td className="mono nowrap">
                    <a href={lien(ctx, "conso", { line: r.phone })}>{formatPhone(r.phone)}</a>
                  </td>
                  <td>{r.sfr || "—"}</td>
                  <td>{app ? nom || "—" : "—"}</td>
                  <td className="muted">{app ? app.service || "—" : "—"}</td>
                  <td className="muted">{r.plan || "—"}</td>
                  <td>{r.ht !== null ? F.eur(r.ht) : "—"}</td>
                  <td>
                    <span className={`badge ${cls}`}>
                      <i className={`bi ${ico}`} /> {lbl}
                    </span>
                  </td>
                  <td className="actions">
                    {app ? (
                      <a
                        className="btn-icon"
                        title="Voir la ligne dans SimCity"
                        href={`/lignes?tab=active&q=${encodeURIComponent(formatPhone(r.phone))}`}
                      >
                        <i className="bi bi-telephone" />
                      </a>
                    ) : null}
                    {r.statut === "unknown_app" ? (
                      <a
                        className="btn-icon txt-success"
                        title="Ajouter cette ligne dans SimCity"
                        href={`/lignes?tab=active&open=modal-add-line&phone=${encodeURIComponent(r.phone)}`}
                      >
                        <i className="bi bi-plus-circle" />
                      </a>
                    ) : null}
                    {app?.agentId ? (
                      <a
                        className="btn-icon"
                        title="Fiche utilisateur"
                        href={`/utilisateurs/${app.agentId}`}
                        data-action="voir-agent"
                        data-id={app.agentId}
                        data-nom={`${app.fn} ${app.ln}`.trim()}
                      >
                        <i className="bi bi-person" />
                      </a>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted petit marge-haut-s">
        <i className="bi bi-info-circle" /> « Nom différent » : mettez à jour la fiche SimCity, ou
        faites corriger le nom chez SFR (espace client / commercial) pour retrouver un rapprochement
        propre. « Facturée mais inconnue » : ligne payée qui n'est pas dans votre parc — à vérifier
        en priorité (résiliation oubliée ?). Le bouton{" "}
        <i className="bi bi-plus-circle txt-success" /> ouvre la création de la ligne dans SimCity,
        numéro déjà rempli.
        <br />
        <i className="bi bi-arrow-right-circle" /> Ce rapprochement porte sur ce qui est{" "}
        <strong>facturé</strong>. Pour comparer avec l'état de parc de l'opérateur (forfaits,
        statuts, terminaux, IMEI), voir{" "}
        <a href="/referentiels/parametres?sub=maintenance">
          Référentiels et Paramètres → Maintenance → Import depuis SFR
        </a>
        .
      </p>
    </>
  );
}
