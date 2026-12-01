import { ScriptsApres } from "@/components/scripts-apres";
import { formatPhone } from "@/lib/format";
import { statut } from "@/lib/libelles";
import { statutDemande } from "@/modules/demandes/server";
import { dateCourte } from "@/modules/demandes/vues";
import { donneesTableau, type Graphique } from "@/modules/tableau/server";
import { donneesAVerifier, type GroupeAVerifier } from "@/modules/tableau/verifications";
import { contextePage } from "@/server/page";

/** Bloc « Données à vérifier » : un volet repliable par type d'incohérence. */
function DonneesAVerifier({ groupes }: { groupes: GroupeAVerifier[] }) {
  const total = groupes.reduce((n, g) => n + g.total, 0);
  return (
    <div className="card verifier-tableau">
      <div className="card-header entete-flex">
        <span className="card-title">🔎 Données à vérifier ({total})</span>
        <span className="muted petit">
          Incohérences du référentiel, recalculées à chaque visite
        </span>
      </div>
      {groupes.map((g) => (
        <details key={g.cle} className="acc">
          <summary>
            {g.titre}
            <span className="badge badge-warning">{g.total}</span>
          </summary>
          <div className="verifier-corps">
            <p className="muted petit">{g.aide}</p>
            <ul className="verifier-liste">
              {g.elements.map((e) => (
                <li key={`${e.lien}-${e.libelle}`}>
                  <a href={e.lien} className="cell-link">
                    {e.libelle}
                  </a>
                  {e.detail ? <span className="muted petit"> — {e.detail}</span> : null}
                </li>
              ))}
            </ul>
            {g.total > g.elements.length ? (
              <p className="muted petit">
                … et {g.total - g.elements.length} autre(s) : corrigez les premières, la liste se
                met à jour.
              </p>
            ) : null}
          </div>
        </details>
      ))}
    </div>
  );
}

export const metadata = { title: "Tableau de bord – SimCity" };

const euros = (n: number) =>
  n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function CarteGraphique({
  titre,
  icone,
  lien,
  graphique,
  vide,
}: {
  titre: string;
  icone: string;
  lien: string;
  graphique: Graphique;
  vide: React.ReactNode;
}) {
  return (
    <div className="card sans-marge">
      <div className="card-header entete-flex">
        <span>
          <i className={`bi ${icone}`} /> {titre}
        </span>
        <a href={lien} className="card-see-all">
          Voir tout <i className="bi bi-arrow-right" />
        </a>
      </div>
      <div className="zone-graphique">
        {graphique.labels.length ? (
          <canvas data-graphique={JSON.stringify(graphique)} />
        ) : (
          <div className="graphique-vide">{vide}</div>
        )}
      </div>
    </div>
  );
}

function LienAgent({ id, nom }: { id: number; nom: string }) {
  return (
    <a
      href={`/utilisateurs/${id}`}
      className="cell-link"
      data-action="voir-agent"
      data-id={id}
      data-nom={nom}
      title="Ouvrir la fiche utilisateur"
    >
      {nom}
    </a>
  );
}

/** Tableau de bord (port de ?page=dashboard). */
export default async function TableauDeBord() {
  await contextePage();
  const [d, aVerifier] = await Promise.all([donneesTableau(), donneesAVerifier()]);
  const maintenant = Date.now();
  const alertes =
    d.lignesStock <= d.seuilSim ||
    d.materielsStock <= d.seuilMateriel ||
    d.suspendues > 0 ||
    d.sansConso.nombre > 0 ||
    d.bonsExpires > 0 ||
    d.bonsBientot > 0 ||
    d.aQualifier > 0 ||
    d.validees > 0 ||
    d.auRalenti > 0;

  return (
    <div className="dashboard-grid">
      <div className="relatif recherche-globale">
        <div className="search-bar">
          <span className="search-bar-icon txt-primary">
            <i className="bi bi-search" />
          </span>
          <input
            type="text"
            id="dash-search"
            placeholder="Recherche globale : N° de ligne, IMEI, ICCID, Utilisateur..."
            autoComplete="off"
          />
          <button
            type="button"
            className="search-bar-clear"
            id="dash-clear"
            style={{ display: "none" }}
            title="Effacer"
          >
            <i className="bi bi-x-lg" />
          </button>
        </div>
        <div id="dash-search-results" style={{ display: "none" }} />
      </div>

      <div className="kpi-row">
        <div className="kpi-card kpi-green">
          <a href="/utilisateurs" className="kpi-main">
            <div className="kpi-icon">
              <i className="bi bi-building" />
            </div>
            <div className="kpi-info">
              <span className="kpi-val">{d.agents}</span>
              <span className="kpi-label">Utilisateurs</span>
            </div>
          </a>
          <a
            href="/utilisateurs?open=modal-add-agent"
            className="kpi-add"
            title="Créer un utilisateur"
          >
            <i className="bi bi-plus-lg" /> Nouvel utilisateur
          </a>
        </div>
        <div className="kpi-card kpi-blue">
          <a href="/lignes?tab=active" className="kpi-main">
            <div className="kpi-icon">
              <i className="bi bi-telephone" />
            </div>
            <div className="kpi-info">
              <span className="kpi-val">{d.lignesActives}</span>
              <span className="kpi-label">Lignes actives</span>
              <span className="kpi-sub">
                {d.lignesStock} en stock (non attribuée{d.lignesStock > 1 ? "s" : ""})
              </span>
            </div>
          </a>
          <a href="/lignes?open=modal-add-line" className="kpi-add" title="Créer une ligne / SIM">
            <i className="bi bi-plus-lg" /> Nouvelle ligne
          </a>
        </div>
        <div className="kpi-card kpi-violet">
          <a href="/materiels?tab=active" className="kpi-main">
            <div className="kpi-icon">
              <i className="bi bi-phone" />
            </div>
            <div className="kpi-info">
              <span className="kpi-val">{d.materielsDeployes}</span>
              <span className="kpi-label">Mobiles déployés</span>
              <span className="kpi-sub">
                {d.materielsStock} {d.materielsStock > 1 ? "terminaux" : "terminal"} en stock
              </span>
            </div>
          </a>
          <a
            href="/materiels?open=modal-add-device"
            className="kpi-add"
            title="Ajouter un matériel"
          >
            <i className="bi bi-plus-lg" /> Nouveau matériel
          </a>
        </div>
      </div>

      {alertes ? (
        <div className="alertes-tableau">
          <h4>
            <i className="bi bi-exclamation-triangle-fill" /> Points d'attention immédiats
          </h4>
          <ul>
            {d.lignesStock <= d.seuilSim ? (
              <li>
                <strong>Stock SIM bas :</strong> Il ne reste que{" "}
                <strong className="txt-warning">{d.lignesStock}</strong> carte(s) SIM disponible(s)
                (seuil : {d.seuilSim}). <a href="/referentiels/parametres">Modifier le seuil →</a>
              </li>
            ) : null}
            {d.materielsStock <= d.seuilMateriel ? (
              <li>
                <strong>Stock Smartphones bas :</strong> Il ne reste que{" "}
                <strong className="txt-danger">{d.materielsStock}</strong> terminal(aux)
                disponible(s) (seuil : {d.seuilMateriel}).{" "}
                <a href="/referentiels/parametres">Modifier le seuil →</a>
              </li>
            ) : null}
            {d.suspendues > 0 ? (
              <li>
                <strong>Lignes Suspendues :</strong>{" "}
                <strong className="txt-warning">{d.suspendues}</strong> ligne(s) hors service
                (pensez à les résilier si inactives).{" "}
                <a href="/lignes?tab=suspended">Voir les lignes →</a>
              </li>
            ) : null}
            {d.sansConso.nombre > 0 ? (
              <li>
                <strong>
                  <a href="/facturation?tab=alerts&type=zero" className="lien-herite">
                    Lignes facturées sans consommation
                  </a>{" "}
                  :
                </strong>{" "}
                <strong className="txt-info">{d.sansConso.nombre}</strong> ligne(s) payée(s) sans
                aucun usage depuis au moins {d.moisSansConso} mois —{" "}
                <strong>{euros(d.sansConso.euros)} € HT/mois</strong>, soit{" "}
                {euros(d.sansConso.euros * 12)} € par an.{" "}
                <a href="/facturation?tab=alerts&type=zero">Voir le détail →</a>
              </li>
            ) : null}
            {d.bonsExpires > 0 ? (
              <li>
                <strong>Bons expirés :</strong>{" "}
                <strong className="txt-danger">{d.bonsExpires}</strong> bon(s) en attente dont le
                lien de signature a expiré — regénérez-les depuis la fiche agent.
              </li>
            ) : null}
            {d.bonsBientot > 0 ? (
              <li>
                <strong>Bons à relancer :</strong>{" "}
                <strong className="txt-warning">{d.bonsBientot}</strong> bon(s) en attente expirent
                sous 7 jours — relancez les agents (bouton 📧).
              </li>
            ) : null}
            {d.aQualifier > 0 ? (
              <li>
                <strong>Demandes à qualifier :</strong>{" "}
                <strong className="txt-warning">{d.aQualifier}</strong> demande(s) de téléphone
                attendent le lancement de leur circuit de validation.{" "}
                <a href="/demandes">Ouvrir les demandes →</a>
              </li>
            ) : null}
            {d.validees > 0 ? (
              <li>
                <strong>Demandes validées à traiter :</strong>{" "}
                <strong className="txt-success">{d.validees}</strong> demande(s) ont terminé leur
                circuit — attribuez le matériel et générez le bon de remise.{" "}
                <a href="/demandes">Ouvrir les demandes →</a>
              </li>
            ) : null}
            {d.auRalenti > 0 ? (
              <li>
                <strong>Circuits au ralenti :</strong>{" "}
                <strong className="txt-warning">{d.auRalenti}</strong> demande(s) sans réponse du
                valideur depuis plus de {d.joursRelance} jours (relances automatiques actives).
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}

      {aVerifier.length ? <DonneesAVerifier groupes={aVerifier} /> : null}

      {d.bons.length ? (
        <div className="card">
          <div className="card-header entete-flex">
            <span className="card-title">✍️ Bons en attente de signature ({d.bons.length})</span>
            <a href="/bons" className="lien-entete">
              Voir tout l'historique →
            </a>
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>Bon</th>
                <th>Utilisateur</th>
                <th>Généré le</th>
                <th>Expire le</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {d.bons.map((b) => {
                const exp = b.expiresAt?.getTime() ?? null;
                const expire = exp !== null && exp < maintenant;
                const bientot = !expire && exp !== null && exp < maintenant + 7 * 86_400_000;
                const nom = `${b.agent.firstName ?? ""} ${b.agent.lastName ?? ""}`.trim();
                return (
                  <tr key={b.id}>
                    <td>
                      {b.type === "remise" ? "📥" : "📤"}{" "}
                      <strong className="numero-bon">{b.numero}</strong>{" "}
                      <span className="muted petit">
                        {b.type === "remise" ? "Remise" : "Restitution"}
                      </span>
                    </td>
                    <td>
                      <LienAgent id={b.agentId} nom={nom} />
                    </td>
                    <td>{dateCourte(b.createdAt)}</td>
                    <td>
                      {expire ? (
                        <span className="txt-danger gras">⏰ Expiré</span>
                      ) : bientot && b.expiresAt ? (
                        <span className="txt-warning gras">{dateCourte(b.expiresAt)} ⚠️</span>
                      ) : (
                        <span className="muted">{b.expiresAt ? dateCourte(b.expiresAt) : "—"}</span>
                      )}
                    </td>
                    <td>
                      <a
                        href={`/bon?bon_id=${b.id}`}
                        target="_blank"
                        rel="noopener"
                        className="btn-icon"
                        title="Voir / imprimer / envoyer"
                      >
                        <i className="bi bi-printer" />
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {d.demandes.length ? (
        <div className="card">
          <div className="card-header entete-flex">
            <span className="card-title">
              📱 Demandes de téléphone en cours ({d.demandes.length})
            </span>
            <a href="/demandes" className="lien-entete">
              Voir toutes les demandes →
            </a>
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>N°</th>
                <th>Agent</th>
                <th>Demandeur</th>
                <th>Service</th>
                <th>Statut</th>
                <th>Étape en cours</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {d.demandes.map((r) => {
                const [libelle, classe] = statutDemande(r.status);
                return (
                  <tr key={r.id}>
                    <td>
                      <a href={`/demandes/${r.id}`} className="cell-link numero-demande">
                        {r.numero}
                      </a>
                    </td>
                    <td>
                      <strong>{r.agentName}</strong>
                    </td>
                    <td className="muted" title={r.requesterEmail ?? undefined}>
                      {r.requesterName || "—"}
                    </td>
                    <td className="muted">{r.serviceName || "—"}</td>
                    <td>
                      <span className={`badge ${classe}`}>{libelle}</span>
                    </td>
                    <td className="muted petit">
                      {r.status === "en_validation" ? (
                        <>
                          {r.currentStep}/{r.nbEtapes}
                          {r.libelleEtape ? ` — ${r.libelleEtape}` : ""}
                          {r.auRalenti ? (
                            <span className="txt-warning"> ⚠️ sans réponse</span>
                          ) : null}
                        </>
                      ) : r.status === "a_qualifier" ? (
                        `Déposée le ${dateCourte(r.createdAt)}`
                      ) : (
                        "À attribuer / livrer"
                      )}
                    </td>
                    <td>
                      <a href={`/demandes/${r.id}`} className="btn-icon txt-primary" title="Ouvrir">
                        <i className="bi bi-eye" />
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="grille-2">
        <CarteGraphique
          titre="Répartition par marque"
          icone="bi-phone"
          lien="/marques"
          graphique={d.graphMarques}
          vide={
            <>
              <i className="bi bi-bar-chart" />
              Aucun matériel enregistré.
            </>
          }
        />
        <CarteGraphique
          titre="Top 5 Services (Lignes actives)"
          icone="bi-building"
          lien="/referentiels/services"
          graphique={d.graphServices}
          vide={
            <>
              <i className="bi bi-building" />
              Aucune ligne active rattachée à un service.
              <span className="petit">
                Assignez un service aux lignes pour voir la répartition.
              </span>
            </>
          }
        />
      </div>

      <div className="card">
        <div className="card-header">
          <span className="card-title">
            <i className="bi bi-telephone" /> Dernières lignes enregistrées
          </span>
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>Numéro</th>
              <th>Utilisateur</th>
              <th>Forfait</th>
              <th>Statut</th>
            </tr>
          </thead>
          <tbody>
            {!d.recentes.length ? (
              <tr>
                <td colSpan={4} className="empty-cell">
                  Aucune ligne récente
                </td>
              </tr>
            ) : null}
            {d.recentes.map((l) => {
              const [libelle, classe] = statut(l.status);
              return (
                <tr key={l.id}>
                  <td>
                    <a
                      href={`/lignes?open_line=${l.id}`}
                      className="cell-link numero-ligne"
                      title="Ouvrir la fiche de la ligne"
                    >
                      {formatPhone(l.phoneNumber)}
                    </a>
                  </td>
                  <td>
                    {l.agent ? (
                      <LienAgent
                        id={l.agent.id}
                        nom={`${l.agent.firstName ?? ""} ${l.agent.lastName ?? ""}`.trim()}
                      />
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>
                    <span className="badge badge-muted">{l.plan?.name || "Non défini"}</span>
                  </td>
                  <td>
                    <span className={`badge ${classe}`}>{libelle}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ScriptsApres srcs={["/vendor/chart.umd.min.js", "/js/graphiques.js", "/js/tableau.js"]} />
    </div>
  );
}
