/** Onglet « Factures » : import des PDF, compte rendu, liste (port de ?page=invoices&tab=import). */
import { Csrf } from "@/components/ui";
import type { Contexte } from "@/modules/facturation/donnees";
import * as F from "@/modules/facturation/format";
import type { CompteRendu } from "@/modules/facturation/import";
import { lien } from "@/modules/facturation/vues/commun";
import { prisma } from "@/server/db";
import type { CurrentUser } from "@/server/guards";

const TYPES: Record<string, [string, string]> = {
  lines: ["Mensuelle — détail lignes", "badge-success"],
  devices: ["Terminaux", "badge-info"],
  manual: ["Régularisation", "badge-warning"],
  credit: ["Avoir", "badge-danger"],
  other: ["Autre", "badge-muted"],
};
const ISSUES: Record<string, [string, string, string]> = {
  ok: ["Importée", "badge-success", "bi-check-circle"],
  duplicate: ["Déjà importée — ignorée", "badge-warning", "bi-copy"],
  error: ["Erreur", "badge-danger", "bi-x-circle"],
};

export async function Factures({
  ctx,
  user,
  csrf,
  rapport,
}: {
  ctx: Contexte;
  user: CurrentUser;
  csrf: string;
  rapport: CompteRendu[] | null;
}) {
  const [factures, sommes, portails] = await Promise.all([
    prisma.invoice.findMany({
      where: ctx.acct ? { billingAccount: ctx.acct } : {},
      orderBy: [{ invoiceDate: "desc" }, { invoiceNumber: "desc" }],
    }),
    prisma.invoiceLine.groupBy({ by: ["invoiceId"], _sum: { totalHt: true } }),
    prisma.operator.findMany({
      where: { website: { not: null }, NOT: { website: "" } },
      orderBy: { name: "asc" },
    }),
  ]);
  const sommeDe = new Map(sommes.map((s) => [s.invoiceId, Number(s._sum.totalHt ?? 0)]));
  const admin = user.isSuperAdmin;
  const manquantes = ctx.alertes.missing;

  return (
    <>
      <div className="card marge-bas-l">
        <div className="card-header">
          <i className="bi bi-cloud-upload" /> Importer des factures PDF
        </div>
        {!admin ? (
          <p className="muted note-vide">
            <i className="bi bi-lock" /> L'import des factures est réservé aux super-administrateurs
            : une facture mensuelle verse en base la liste nominative complète du parc et de ses
            consommations. Les onglets d'analyse restent consultables.
          </p>
        ) : (
          <>
            <form
              method="POST"
              action="/envoi/facturation"
              encType="multipart/form-data"
              className="corps-import"
            >
              <Csrf jeton={csrf} />
              <input type="hidden" name="_action" value="upload" />
              <p className="texte-import">
                Déposez une ou plusieurs factures PDF de l'opérateur (multi-sélection possible).
                Types reconnus automatiquement :{" "}
                <span className="badge badge-success">9A… mensuelle</span>{" "}
                <span className="badge badge-info">9T… terminaux</span>{" "}
                <span className="badge badge-warning">9AF… régularisation</span>{" "}
                <span className="badge badge-danger">9AA… avoir</span>. Les factures déjà importées
                (même n°) sont ignorées — l'import est rejouable sans doublons.
              </p>
              {portails.length === 1 ? (
                <p className="lien-portail">
                  <a href={portails[0].website ?? "#"} target="_blank" rel="noopener noreferrer">
                    <i className="bi bi-box-arrow-up-right" /> Télécharger les factures sur l'espace
                    client {portails[0].name}
                  </a>
                  <span className="muted">
                    {" "}
                    — sélectionnez la période chez l'opérateur, puis déposez les PDF ici.
                  </span>
                </p>
              ) : portails.length ? (
                <div className="lien-portail">
                  <details className="menu-portails">
                    <summary>
                      <i className="bi bi-box-arrow-up-right" /> Télécharger les factures sur
                      l'espace client <i className="bi bi-chevron-down petit" />
                    </summary>
                    <span className="liste-portails">
                      {portails.map((o) => (
                        <a
                          key={o.id}
                          href={o.website ?? "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {o.name}
                        </a>
                      ))}
                    </span>
                  </details>
                  <span className="muted">
                    {" "}
                    — sélectionnez la période chez l'opérateur, puis déposez les PDF ici.
                  </span>
                </div>
              ) : (
                <p className="muted lien-portail">
                  <i className="bi bi-info-circle" /> Renseignez le <strong>site web</strong> sur la
                  fiche de l'opérateur (
                  <a href="/referentiels/operateurs" className="txt-primary">
                    Référentiels → Opérateurs
                  </a>
                  ) pour disposer ici d'un raccourci vers le téléchargement des factures.
                </p>
              )}
              {manquantes.length ? (
                <p className="alerte-manquantes">
                  <i className="bi bi-file-earmark-x txt-warning" />{" "}
                  <strong>{manquantes.length} facture(s) manquante(s)</strong> sur la période
                  analysée :{" "}
                  {manquantes
                    .slice(0, 6)
                    .map((m) =>
                      m.detail.startsWith("Aucune facture importée pour ")
                        ? `${m.detail
                            .replace(/^Aucune facture importée pour /, "")
                            .split("—")[0]
                            .trim()} (${m.who})`
                        : m.detail,
                    )
                    .join(" · ")}
                  {manquantes.length > 6 ? ` et ${manquantes.length - 6} autre(s)` : ""}.{" "}
                  <a href={lien(ctx, "alerts", { type: "missing" })}>Voir la liste complète</a>
                </p>
              ) : null}
              <div className="ligne-depot">
                <input
                  type="file"
                  name="file_data[]"
                  accept=".pdf,application/pdf"
                  multiple
                  required
                  className="champ-fichier"
                />
                <button type="submit" className="btn-primary">
                  <i className="bi bi-upload" /> Importer
                </button>
              </div>
            </form>
            {factures.length ? (
              <form
                method="POST"
                action="/envoi/facturation"
                className="form-reanalyse"
                data-confirm="Ré-analyser toutes les factures depuis les PDF archivés avec le parseur courant ? Le détail par ligne est reconstruit (les totaux peuvent évoluer après une mise à jour du parseur)."
              >
                <Csrf jeton={csrf} />
                <input type="hidden" name="_action" value="reparse" />
                <p className="muted petit">
                  Après une mise à jour de l'application, le bouton ci-dessous relit les PDF
                  archivés avec la dernière version du parseur — sans re-téléverser.
                </p>
                <button type="submit" className="btn-secondary petit">
                  <i className="bi bi-arrow-clockwise" /> Ré-analyser toutes les factures
                </button>
              </form>
            ) : null}
          </>
        )}
      </div>

      {admin ? (
        <p className="muted petit note-parc">
          <i className="bi bi-arrow-right-circle" /> Les factures disent ce qui est{" "}
          <strong>payé</strong>. Pour contrôler ce que l'opérateur a <strong>en parc</strong>{" "}
          (titulaires, forfaits, statuts, terminaux et IMEI), utilisez{" "}
          <a href="/referentiels/parametres?sub=maintenance">
            Référentiels et Paramètres → Maintenance → Import depuis SFR
          </a>
          .
        </p>
      ) : null}

      {rapport?.length ? (
        <div className="card marge-bas-l">
          <div className="card-header">
            <i className="bi bi-clipboard-check" /> Compte rendu du dernier dépôt — {rapport.length}{" "}
            fichier(s)
          </div>
          <table className="data-table petit-tableau">
            <thead>
              <tr>
                <th>Fichier déposé</th>
                <th>Résultat</th>
                <th>N° de facture</th>
                <th>Mois</th>
                <th>Détail</th>
              </tr>
            </thead>
            <tbody>
              {rapport.map((r, i) => {
                const [lbl, cls, ico] = ISSUES[r.status] ?? ISSUES.error;
                return (
                  <tr key={i}>
                    <td className="petit">{r.file || "—"}</td>
                    <td>
                      <span className={`badge badge-mini ${cls}`}>
                        <i className={`bi ${ico}`} /> {lbl}
                      </span>
                    </td>
                    <td className="mono petit">{r.invoice_number ?? "—"}</td>
                    <td>{F.mois(r.month_key ?? r.existing?.month_key ?? null)}</td>
                    <td className="muted petit">
                      {r.status === "ok" ? (
                        <>
                          {r.nb_lines ?? 0} ligne(s)
                          {r.nb_devices ? `, ${r.nb_devices} matériel(s)` : ""}
                          {r.total_ttc != null ? ` · ${F.eur(r.total_ttc)} TTC` : ""}
                          {r.message ? (
                            <>
                              <br />
                              <span className="txt-warning">
                                <i className="bi bi-exclamation-triangle" /> {r.message}
                              </span>
                            </>
                          ) : null}
                        </>
                      ) : r.status === "duplicate" ? (
                        <>
                          déjà en base
                          {r.existing?.imported_at
                            ? ` depuis le ${F.jour(r.existing.imported_at)}`
                            : ""}
                          {r.existing?.imported_by ? ` (${r.existing.imported_by})` : ""}
                        </>
                      ) : (
                        (r.message ?? "erreur")
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="muted petit note-vide">
            <i className="bi bi-info-circle" /> Le contrôle des doublons porte sur le numéro de
            facture : redéposer un dossier complet est sans risque, seules les factures nouvelles
            sont ajoutées.
          </p>
        </div>
      ) : null}

      {ctx.comptes.size > 1 ? (
        <form method="get" action="/facturation" className="barre-periode">
          <input type="hidden" name="tab" value="import" />
          <label htmlFor="imp-acct">Compte de facturation</label>
          <select name="acct" id="imp-acct" defaultValue={ctx.acct} data-soumettre>
            <option value="">
              Tous les comptes ({[...ctx.comptes.values()].reduce((s, c) => s + c.nb, 0)} factures)
            </option>
            {[...ctx.comptes.entries()].map(([a, c]) => (
              <option key={a} value={a}>
                {ctx.lblCompte(a)} ({c.nb} factures)
              </option>
            ))}
          </select>
        </form>
      ) : null}
      <div className="search-bar-wrap">
        <div className="search-bar">
          <span className="search-bar-icon">
            <i className="bi bi-search" />
          </span>
          <input
            type="text"
            placeholder="Filtrer par n°, compte, mois..."
            data-table-search="tbody-inv"
            data-count="count-inv"
          />
        </div>
        <div className="search-count" id="count-inv" />
      </div>
      <div className="card defilement-x">
        <table className="data-table">
          <thead>
            <tr>
              <th>N° de facture</th>
              <th>Type</th>
              <th>Compte</th>
              <th>Date</th>
              <th>Mois conso</th>
              <th>Total HT</th>
              <th>Total TTC</th>
              <th>Lignes</th>
              <th>Contrôle</th>
              <th>Importée</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="tbody-inv">
            {!factures.length ? (
              <tr>
                <td colSpan={11} className="empty-cell">
                  Aucune facture importée
                </td>
              </tr>
            ) : null}
            {factures.map((f) => {
              const [tl, tc] = TYPES[f.invoiceType] ?? TYPES.other;
              const ecart =
                f.invoiceType === "lines" && f.totalHt !== null
                  ? Math.round(((sommeDe.get(f.id) ?? 0) - Number(f.totalHt)) * 100) / 100
                  : null;
              return (
                <tr key={f.id}>
                  <td className="mono petit">{f.invoiceNumber}</td>
                  <td>
                    <span className={`badge ${tc}`}>{tl}</span>
                  </td>
                  <td className="muted">{f.billingAccount || "—"}</td>
                  <td>{F.jour(f.invoiceDate)}</td>
                  <td>{f.invoiceType === "lines" ? F.mois(f.monthKey) : "—"}</td>
                  <td className="gras">{f.totalHt !== null ? F.eur(f.totalHt) : "—"}</td>
                  <td>{f.totalTtc !== null ? F.eur(f.totalTtc) : "—"}</td>
                  <td>{f.invoiceType === "lines" ? f.nbLines : "—"}</td>
                  <td>
                    {ecart === null ? (
                      "—"
                    ) : Math.abs(ecart) < 0.02 ? (
                      <span
                        className="badge badge-success"
                        title="La somme du détail par ligne égale le total de la facture"
                      >
                        <i className="bi bi-check-lg" /> détail = total
                      </span>
                    ) : (
                      <span
                        className="badge badge-warning"
                        title={`Somme du détail par ligne : ${F.eur(sommeDe.get(f.id) ?? 0)}`}
                      >
                        <i className="bi bi-exclamation-triangle" /> écart {F.eur(ecart)}
                      </span>
                    )}
                  </td>
                  <td className="muted petit">
                    {F.jour(f.importedAt)}
                    <br />
                    {f.importedBy ?? ""}
                  </td>
                  <td className="actions">
                    {f.pdfPath ? (
                      <a
                        className="btn-icon"
                        title="Ouvrir le PDF archivé (accès authentifié)"
                        href={`/facture-pdf/${f.id}`}
                        target="_blank"
                        rel="noopener"
                      >
                        <i className="bi bi-filetype-pdf" />
                      </a>
                    ) : null}
                    {admin ? (
                      <form
                        method="POST"
                        action="/envoi/facturation"
                        className="en-ligne"
                        data-confirm="Supprimer cette facture et tout son détail par ligne ?"
                      >
                        <Csrf jeton={csrf} />
                        <input type="hidden" name="_action" value="delete" />
                        <input type="hidden" name="_id" value={f.id} />
                        <button type="submit" className="btn-icon btn-del" title="Supprimer">
                          <i className="bi bi-trash3" />
                        </button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
