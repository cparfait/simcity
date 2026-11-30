import { ScriptsApres } from "@/components/scripts-apres";
import { Onglets } from "@/components/ui";
import { STATUTS_CLOS, STATUTS_OUVERTS, statutDemande } from "@/modules/demandes/server";
import { dateCourte } from "@/modules/demandes/vues";
import { prisma } from "@/server/db";
import { contextePage } from "@/server/page";
import { urlPublique } from "@/server/url";

export const metadata = { title: "Demandes de téléphone – SimCity" };

const ORDRE = [...STATUTS_OUVERTS, ...STATUTS_CLOS];

/** Liste des demandes (port de ?page=requests) : « En cours » et « Terminées ». */
export default async function Demandes() {
  const { search } = await contextePage();
  const closes = search.get("closed") === "1";
  const [enCours, terminees, demandes] = await Promise.all([
    prisma.request.count({ where: { status: { in: STATUTS_OUVERTS } } }),
    prisma.request.count({ where: { status: { in: STATUTS_CLOS } } }),
    prisma.request.findMany({
      where: { status: { in: closes ? STATUTS_CLOS : STATUTS_OUVERTS } },
      include: { steps: { select: { ordre: true, label: true, decision: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  demandes.sort((a, b) => ORDRE.indexOf(a.status) - ORDRE.indexOf(b.status));
  const lienPublic = `${await urlPublique()}/demande`;

  return (
    <>
      <div className="page-header entete-demandes">
        <div className="lien-public">
          <span>🔗 Formulaire public :</span>
          <code>{lienPublic}</code>
          <button
            type="button"
            className="btn-secondary btn-petit"
            data-action="copier-lien"
            data-url={lienPublic}
          >
            📋 Copier
          </button>
        </div>
        <a href="/demande" target="_blank" rel="noopener" className="btn-primary sans-soulignement">
          ➕ Nouvelle demande (formulaire)
        </a>
      </div>

      <Onglets
        onglets={[
          {
            href: "/demandes",
            libelle: "En cours",
            icone: "bi-hourglass-split",
            actif: !closes,
            badge: enCours,
          },
          {
            href: "/demandes?closed=1",
            libelle: "Terminées",
            icone: "bi-check2-circle",
            actif: closes,
            badge: terminees,
          },
        ]}
      />

      <div className="search-bar-wrap">
        <div className="search-bar">
          <span className="search-bar-icon">
            <i className="bi bi-search" />
          </span>
          <input
            type="text"
            placeholder="Filtrer par numéro, agent, service, statut..."
            data-table-search="tbody-requests"
            data-count="count-req"
          />
        </div>
        <div className="search-count" id="count-req" />
      </div>

      <div className="card defilement-x">
        <table className="data-table">
          <thead>
            <tr>
              <th>N°</th>
              <th>Déposée le</th>
              <th>Agent</th>
              <th>Demandeur</th>
              <th>Service</th>
              <th>Type</th>
              <th>Statut</th>
              <th>Avancement</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="tbody-requests">
            {!demandes.length ? (
              <tr>
                <td colSpan={9} className="empty-cell">
                  {closes
                    ? "Aucune demande terminée pour l'instant."
                    : "Aucune demande en cours. Diffusez le lien du formulaire public ci-dessus."}
                </td>
              </tr>
            ) : null}
            {demandes.map((r) => {
              const [libelle, classe] = statutDemande(r.status);
              const nb = r.steps.length;
              const ok = r.steps.filter((s) => s.decision === "approuve").length;
              const courante = r.steps.find((s) => s.ordre === r.currentStep);
              return (
                <tr
                  key={r.id}
                  className={r.status === "refusee" || r.status === "annulee" ? "attenue" : ""}
                >
                  <td>
                    <a href={`/demandes/${r.id}`} className="cell-link numero-demande">
                      {r.numero}
                    </a>
                  </td>
                  <td className="muted">{dateCourte(r.createdAt)}</td>
                  <td>
                    <strong>{r.agentName}</strong>
                    {r.agentId ? null : (
                      <span className="muted petit" title="Non rattachée au référentiel">
                        {" "}
                        ⚠️
                      </span>
                    )}
                  </td>
                  <td>
                    {r.requesterName || "—"}
                    {r.requesterEmail ? (
                      <>
                        <br />
                        <span className="muted petit">{r.requesterEmail}</span>
                      </>
                    ) : null}
                  </td>
                  <td className="muted">{r.serviceName || "—"}</td>
                  <td>
                    <span className="badge badge-muted">
                      {r.type === "renouvellement" ? "♻️ Renouvellement" : "🆕 Attribution"}
                    </span>
                  </td>
                  <td>
                    <span className={`badge ${classe}`}>{libelle}</span>
                  </td>
                  <td className="muted petit">
                    {r.status === "en_validation"
                      ? `Étape ${r.currentStep}/${nb}${courante?.label ? ` — ${courante.label}` : ""}`
                      : nb > 0
                        ? `${ok}/${nb} visas favorables`
                        : "—"}
                  </td>
                  <td>
                    <a
                      href={`/demandes/${r.id}`}
                      className="btn-icon txt-primary"
                      title="Ouvrir la demande"
                    >
                      <i className="bi bi-eye" />
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ScriptsApres srcs={["/js/bon.js"]} />
    </>
  );
}
