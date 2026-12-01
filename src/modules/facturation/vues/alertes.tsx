/** Onglet « Alertes » : une seule liste triée par impact (port de tab=alerts). */
import { Csrf } from "@/components/ui";
import { formatPhone } from "@/lib/format";
import { type Alerte, type Contexte, GROUPES, type Groupe } from "@/modules/facturation/donnees";
import * as F from "@/modules/facturation/format";
import { lien, Periode } from "@/modules/facturation/vues/commun";
import type { CurrentUser } from "@/server/guards";

const META: Record<Groupe, [string, string, string, string]> = {
  missing: [
    "Facture manquante",
    "bi-file-earmark-x",
    "badge-danger",
    "Un mois sans facture pour un compte actif : les compteurs de ce mois sont faux.",
  ],
  zero: [
    "Ligne sans consommation",
    "bi-moon-stars",
    "badge-info",
    "Économie possible : la ligne est payée mais inutilisée.",
  ],
  hf: [
    "Hors-forfait",
    "bi-cash-coin",
    "badge-warning",
    "Consommations facturées en plus de l'abonnement.",
  ],
  surtaxe: [
    "Numéro surtaxé",
    "bi-telephone-plus",
    "badge-danger",
    "Appels vers des numéros à tarification spéciale.",
  ],
  intl: [
    "International",
    "bi-globe-americas",
    "badge-danger",
    "Appels ou data hors de France / en itinérance.",
  ],
  remise: [
    "Remise marché",
    "bi-percent",
    "badge-danger",
    "Abonnement au prix catalogue : remise non appliquée ?",
  ],
  var: [
    "Variation de conso",
    "bi-activity",
    "badge-muted",
    "Écart de volume vs les 3 mois précédents (souvent sans impact financier).",
  ],
  global: [
    "Montant global",
    "bi-graph-up-arrow",
    "badge-danger",
    "Le total du parc a fortement bougé d'un mois sur l'autre.",
  ],
};

/**
 * Enjeu global sans double comptage : par ligne, la plus coûteuse de ses alertes ; les
 * indicateurs de parc (facture manquante, montant global) sont des signaux, pas des
 * économies mensuelles.
 */
export function enjeuTotal(alertes: Record<Groupe, Alerte[]>): number {
  const parLigne = new Map<string, number>();
  for (const g of GROUPES) {
    if (g === "missing" || g === "global") continue;
    for (const a of alertes[g]) {
      if (!a.phone) continue;
      parLigne.set(a.phone, Math.max(parLigne.get(a.phone) ?? 0, a.impact));
    }
  }
  return [...parLigne.values()].reduce((s, v) => s + v, 0);
}

export function Alertes({
  ctx,
  type,
  user,
  csrf,
}: {
  ctx: Contexte;
  type: string;
  user: CurrentUser;
  csrf: string;
}) {
  const plat = GROUPES.flatMap((g) => ctx.alertes[g].map((a) => ({ ...a, type: g })));
  plat.sort((x, y) => y.impact - x.impact || (y.type < x.type ? -1 : y.type > x.type ? 1 : 0));
  const nb = (g: Groupe) => ctx.alertes[g].length;
  const impact = (g: Groupe) => ctx.alertes[g].reduce((s, a) => s + a.impact, 0);
  const filtre = (GROUPES as readonly string[]).includes(type) ? (type as Groupe) : "";
  const total = enjeuTotal(ctx.alertes);
  const affiche = filtre === "" ? total : impact(filtre);
  let premier: Groupe | null = null;
  for (const g of GROUPES)
    if (impact(g) > 0 && (!premier || impact(g) > impact(premier))) premier = g;
  if (!premier) premier = GROUPES.find((g) => nb(g) > 0) ?? null;
  const visibles = plat.filter((a) => !filtre || a.type === filtre);
  const t = ctx.thr;

  return (
    <>
      <Periode ctx={ctx} tab="alerts" extra={filtre ? { type: filtre } : {}} />
      <div className="entete-alertes">
        <p className="muted sans-marge">
          Alertes sur <strong>{F.mois(ctx.latest)}</strong> (mois d'arrivée de la période), comparé
          aux 3 mois précédents.
        </p>
        {user.isSuperAdmin ? (
          <button type="button" className="btn-secondary petit" data-action="bascule-seuils">
            <i className="bi bi-sliders" /> Seuils d'alerte
          </button>
        ) : null}
      </div>

      {user.isSuperAdmin ? (
        <div className="card marge-bas-l" id="inv-thresholds" style={{ display: "none" }}>
          <div className="card-header">
            <i className="bi bi-sliders" /> Seuils d'alerte
          </div>
          <form method="POST" action="/envoi/facturation" className="grille-seuils">
            <Csrf jeton={csrf} />
            <input type="hidden" name="_action" value="thresholds" />
            {(
              [
                ["inv_alert_var_pct", "Variation (%) vs moyenne 3 mois", t.var_pct, "1", 0],
                [
                  "inv_alert_var_min_eur",
                  "Impact minimal variation (€ HT)",
                  t.var_min_eur,
                  "0.5",
                  0,
                ],
                ["inv_alert_zero_months", "Mois sans consommation", t.zero_months, "1", 1],
                ["inv_alert_hf_eur", "Hors-forfait (€ HT / mois)", t.hf_eur, "0.5", 0],
                ["inv_alert_intl_eur", "International (€ HT / mois)", t.intl_eur, "0.5", 0],
                ["inv_alert_surtaxe_eur", "Surtaxés (€ HT / mois)", t.surtaxe_eur, "0.5", 0],
                ["inv_alert_remise_pct", "Remise marché attendue (%)", t.remise_pct, "0.01", 0],
              ] as const
            ).map(([k, l, v, pas, min]) => (
              <div className="form-group" key={k}>
                <label htmlFor={k}>{l}</label>
                <input
                  type="number"
                  id={k}
                  name={k}
                  step={pas}
                  min={min}
                  max={k === "inv_alert_remise_pct" ? 100 : undefined}
                  defaultValue={v}
                />
              </div>
            ))}
            <div>
              <button type="submit" className="btn-primary">
                <i className="bi bi-check-lg" /> Enregistrer
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {!ctx.nbAlertes ? (
        <div className="card vide-facturation">
          <div className="vide-icone txt-success">
            <i className="bi bi-check-circle" />
          </div>
          <p>
            Aucune alerte sur {F.mois(ctx.latest)} avec les seuils actuels. Tout est sous contrôle.
          </p>
        </div>
      ) : (
        <>
          <div className="kpi-factures marge-bas">
            <div className="card kpi-facture">
              <div className="kpi-titre">Enjeu identifié</div>
              <div className="kpi-valeur txt-warning">
                {F.eur(total)} <span className="kpi-unite">HT/mois</span>
              </div>
              <div className="muted">{F.eur(total * 12)} sur 12 mois</div>
            </div>
            <div className="card kpi-facture">
              <div className="kpi-titre">Alertes</div>
              <div className="kpi-valeur">{ctx.nbAlertes}</div>
              <div className="muted">dont {nb("var")} sans impact financier</div>
            </div>
            <div className="card kpi-facture">
              <div className="kpi-titre">Premier poste</div>
              {premier && impact(premier) > 0 ? (
                <>
                  <div className="kpi-valeur txt-info">{F.eur(impact(premier))}</div>
                  <div className="muted">
                    {META[premier][0]} · {nb(premier)} ligne(s)
                  </div>
                </>
              ) : (
                <>
                  <div className="kpi-valeur txt-success">—</div>
                  <div className="muted">
                    aucune alerte chiffrable{premier ? ` · ${META[premier][0]} seulement` : ""}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="filtres-badges">
            <a
              href={lien(ctx, "alerts")}
              className={`badge ${filtre === "" ? "badge-info" : "badge-muted"}`}
            >
              Tout ({ctx.nbAlertes})
            </a>
            {GROUPES.filter((g) => nb(g)).map((g) => (
              <a
                key={g}
                href={lien(ctx, "alerts", { type: g })}
                className={`badge ${filtre === g ? META[g][2] : "badge-muted"}`}
                title={META[g][3]}
              >
                <i className={`bi ${META[g][1]}`} /> {META[g][0]} ({nb(g)})
                {impact(g) > 0 ? ` · ${F.eur(impact(g))}` : ""}
              </a>
            ))}
          </div>
          {filtre ? (
            <p className="muted petit note-compte">
              <i className="bi bi-info-circle" /> {META[filtre][3]}{" "}
              {affiche > 0 ? (
                <>
                  Enjeu de ce poste : <strong>{F.eur(affiche)} HT/mois</strong>.
                </>
              ) : null}
            </p>
          ) : null}

          <div className="search-bar-wrap">
            <div className="search-bar">
              <span className="search-bar-icon">
                <i className="bi bi-search" />
              </span>
              <input
                type="text"
                placeholder="Filtrer par numéro, nom, type d'alerte..."
                data-table-search="tbody-alerts"
                data-count="count-alerts"
              />
            </div>
            <div className="search-count" id="count-alerts" />
          </div>
          <div className="card defilement-x">
            <table className="data-table petit-tableau">
              <thead>
                <tr>
                  <th className="col-ligne">Ligne</th>
                  <th className="col-user">Utilisateur</th>
                  <th className="col-typealerte">Type</th>
                  <th>Détail</th>
                  <th className="col-impact droite">Impact HT</th>
                  <th className="col-action" />
                </tr>
              </thead>
              <tbody id="tbody-alerts">
                {!visibles.length ? (
                  <tr>
                    <td colSpan={6} className="empty-cell">
                      Aucune alerte pour ce filtre
                    </td>
                  </tr>
                ) : null}
                {visibles.map((a, i) => {
                  const [lbl, ico, cls] = META[a.type];
                  return (
                    <tr key={i}>
                      <td className="mono nowrap">
                        {a.phone ? (
                          <a href={lien(ctx, "conso", { line: a.phone })}>{formatPhone(a.phone)}</a>
                        ) : (
                          <span className="muted">tout le parc</span>
                        )}
                      </td>
                      <td>
                        {a.who || "—"}
                        {a.plan ? (
                          <>
                            <br />
                            <span className="muted tres-petit">{a.plan}</span>
                          </>
                        ) : null}
                      </td>
                      <td>
                        <span className={`badge badge-mini ${cls}`}>
                          <i className={`bi ${ico}`} /> {lbl}
                        </span>
                      </td>
                      <td>{a.detail}</td>
                      <td className={`droite mono ${a.impact > 0 ? "gras" : "muted"}`}>
                        {a.impact > 0 ? F.eur(a.impact) : "—"}
                      </td>
                      <td className="actions">
                        {a.phone && ctx.ref.has(a.phone) ? (
                          <a
                            className="btn-icon"
                            title="Voir la ligne dans SimCity"
                            href={`/lignes?tab=active&q=${encodeURIComponent(formatPhone(a.phone))}`}
                          >
                            <i className="bi bi-telephone" />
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
            <i className="bi bi-lightbulb" /> Trié par impact décroissant : les lignes à « — » ne
            coûtent rien de plus ce mois-ci (variation de volume comprise dans le forfait). Les
            seuils monétaires filtrent ce qui est affiché — un seuil supérieur à la dépense réelle
            du parc rend un poste muet.
          </p>
        </>
      )}
    </>
  );
}
