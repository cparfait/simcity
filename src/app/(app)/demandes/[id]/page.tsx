import { notFound } from "next/navigation";
import { ScriptsApres } from "@/components/scripts-apres";
import { Csrf } from "@/components/ui";
import { dateHeure } from "@/lib/libelles";
import {
  type EtapeCircuit,
  equipementHtml,
  etapesParDefaut,
  lienVisa,
  statutDemande,
  trouverAgent,
  typeDemande,
} from "@/modules/demandes/server";
import { dateA } from "@/modules/demandes/vues";
import { prisma } from "@/server/db";
import { idDeRoute } from "@/server/guards";
import { smtpConfigure } from "@/server/mailer";
import { contextePage } from "@/server/page";

export const metadata = { title: "Demande de téléphone – SimCity" };

function Champs({ id, action, csrf }: { id: number; action: string; csrf: string }) {
  return (
    <>
      <Csrf jeton={csrf} />
      <input type="hidden" name="_action" value={action} />
      <input type="hidden" name="request_id" value={id} />
    </>
  );
}

function Html({ html }: { html: string }) {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: HTML produit par equipementHtml, valeurs échappées.
  return <div className="dotation" dangerouslySetInnerHTML={{ __html: html }} />;
}

function LienAgent({ id, nom }: { id: number; nom: string }) {
  return (
    <a
      href={`/utilisateurs/${id}`}
      className="cell-link"
      data-action="voir-agent"
      data-id={id}
      data-nom={nom}
      title="Ouvrir la fiche"
    >
      <strong>{nom}</strong>
    </a>
  );
}

const nomDe = (a: { firstName: string | null; lastName: string | null }) =>
  `${a.firstName ?? ""} ${a.lastName ?? ""}`.trim();
const jourMois = (d: Date) =>
  d.toLocaleString("fr-FR", {
    timeZone: "Europe/Paris",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Détail d'une demande (port de ?page=requests&view=) : qualification, circuit, suite. */
export default async function Demande({ params }: { params: Promise<{ id: string }> }) {
  const { csrf } = await contextePage();
  const id = idDeRoute((await params).id);
  const req = await prisma.request.findUnique({
    where: { id },
    include: { steps: { orderBy: { ordre: "asc" } }, bon: true },
  });
  if (!req) notFound();

  const aQualifier = req.status === "a_qualifier";
  const [agent, remplace, smtp, brouillon, circuits, historique] = await Promise.all([
    req.agentId
      ? prisma.agent.findUnique({ where: { id: req.agentId }, include: { service: true } })
      : null,
    req.replaceAgent ? trouverAgent(req.replacedAgentEmail, req.replacedAgentName ?? "") : null,
    smtpConfigure(),
    aQualifier ? etapesParDefaut(req.serviceId) : Promise.resolve([] as EtapeCircuit[]),
    aQualifier ? prisma.requestCircuit.findMany({ orderBy: { name: "asc" } }) : Promise.resolve([]),
    prisma.historyLog.findMany({
      where: { entityType: "request", entityId: id },
      orderBy: [{ actionDate: "desc" }, { id: "desc" }],
    }),
  ]);
  const [dotation, dotationRemplace] = await Promise.all([
    agent ? equipementHtml(agent.id) : Promise.resolve(""),
    remplace ? equipementHtml(remplace.id) : Promise.resolve(""),
  ]);
  const [libelle, classe] = statutDemande(req.status);
  const liens = new Map<number, string>();
  for (const s of req.steps) {
    if (req.status === "en_validation" && s.ordre === req.currentStep && s.token) {
      liens.set(s.id, await lienVisa(s.token));
    }
  }
  const etapesCircuits = Object.fromEntries(
    circuits.map((c) => {
      let steps: EtapeCircuit[] = [];
      try {
        steps = JSON.parse(c.steps || "[]") as EtapeCircuit[];
      } catch {
        steps = [];
      }
      return [c.id, steps];
    }),
  );
  const direction =
    brouillon[0]?.label === "Direction du service"
      ? brouillon[0]
      : { label: "Direction du service", name: "", email: "" };
  const ouverte = req.status === "a_qualifier" || req.status === "en_validation";

  return (
    <>
      <div className="retour-liste">
        <a href="/demandes">← Toutes les demandes</a>
      </div>

      <div className="card">
        <div className="card-header entete-flex">
          <span className="card-title">
            📱 Demande {req.numero} — {req.agentName}
          </span>
          <span className="entete-actions">
            <span className={`badge ${classe}`}>{libelle}</span>
            <a
              href={`/demande-imprimable/${id}`}
              target="_blank"
              rel="noopener"
              className="btn-icon"
              title="Récapitulatif imprimable (pièce justificative)"
            >
              <i className="bi bi-printer" />
            </a>
          </span>
        </div>
        <div className="bandeau-demandeur">
          🙋 <strong>Demandeur :</strong> {req.requesterName || "—"}
          {req.requesterEmail ? (
            <>
              {" — "}
              <a href={`mailto:${req.requesterEmail}`} className="txt-primary">
                {req.requesterEmail}
              </a>
            </>
          ) : null}
        </div>
        <div className="demande-colonnes">
          <div className="demande-colonne">
            <h4 className="titre-colonne">📋 La demande</h4>
            <table className="data-table table-fiche">
              <tbody>
                <tr>
                  <td>Type</td>
                  <td>{typeDemande(req.type)}</td>
                </tr>
                <tr>
                  <td>Bénéficiaire</td>
                  <td>
                    <strong>{req.agentName}</strong>
                    {req.agentFonction ? ` — ${req.agentFonction}` : ""}
                  </td>
                </tr>
                <tr>
                  <td>E-mail bénéficiaire</td>
                  <td>{req.agentEmail || "—"}</td>
                </tr>
                <tr>
                  <td>Demandeur</td>
                  <td>
                    {req.requesterName || "—"}
                    {req.requesterEmail ? ` — ${req.requesterEmail}` : ""}
                  </td>
                </tr>
                <tr>
                  <td>Service</td>
                  <td>{req.serviceName || "—"}</td>
                </tr>
                <tr>
                  <td>Remplacement d'agent</td>
                  <td>
                    {req.replaceAgent
                      ? `Oui${req.replacedAgentName ? ` — ${req.replacedAgentName}` : ""}`
                      : "Non"}
                  </td>
                </tr>
                <tr>
                  <td>Remplacement de téléphone</td>
                  <td>
                    {req.replaceDevice ? (
                      <>
                        Oui — <strong>{req.replaceMotif || "motif non précisé"}</strong>
                      </>
                    ) : (
                      "Non"
                    )}
                  </td>
                </tr>
                <tr>
                  <td>Déposée le</td>
                  <td>{dateA(req.createdAt)}</td>
                </tr>
                {req.refusalReason ? (
                  <tr>
                    <td>Motif de clôture</td>
                    <td className="txt-danger">{req.refusalReason}</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
            <div className="encart">
              <div className="encart-titre">Motivation du besoin</div>
              <div className="pre-ligne">{req.motivation}</div>
            </div>
          </div>

          <div className="demande-colonne">
            <h4 className="titre-colonne">👤 Agent au référentiel & équipement actuel</h4>
            {agent ? (
              <div className="encart">
                <LienAgent id={agent.id} nom={nomDe(agent)} />{" "}
                <span className="muted">— {agent.service?.name || "Aucun service"}</span>
                <Html html={dotation} />
              </div>
            ) : (
              <div className="encart encart-alerte">
                ⚠️ Demande non rattachée au référentiel — l'équipement actuel n'est pas visible des
                valideurs. Liez l'agent (ou créez-le d'abord dans « Utilisateurs »).
              </div>
            )}
            {req.replaceAgent ? (
              <div className="encart">
                <div className="encart-titre">♻️ Agent remplacé</div>
                {remplace ? (
                  <>
                    <LienAgent id={remplace.id} nom={nomDe(remplace)} />
                    {req.replacedAgentEmail ? (
                      <span className="muted petit"> — {req.replacedAgentEmail}</span>
                    ) : null}
                    <Html html={dotationRemplace} />
                    <div className="muted petit marge-haut">
                      💡 Matériel / lignes à récupérer ou transférer au nouvel agent.
                    </div>
                  </>
                ) : (
                  <>
                    <span>{req.replacedAgentName || "Nom non précisé"}</span>
                    <div className="muted petit marge-haut">
                      Agent introuvable au référentiel — aucune dotation connue dans l'outil.
                    </div>
                  </>
                )}
              </div>
            ) : null}
            {ouverte || req.status === "validee" ? (
              <form method="POST" action="/demandes" className="lier-agent">
                <Champs id={id} action="link_agent" csrf={csrf} />
                <div className="relatif flex-1">
                  <input
                    type="text"
                    id="reqlink-agent_search"
                    placeholder="🔎 Rechercher l'agent au référentiel (vide = délier)"
                    autoComplete="off"
                    data-agent-picker="reqlink"
                    defaultValue={
                      agent ? `${agent.lastName ?? ""} ${agent.firstName ?? ""}`.trim() : ""
                    }
                  />
                  <input
                    type="hidden"
                    name="agent_id"
                    id="reqlink-agent_id"
                    defaultValue={req.agentId ?? ""}
                  />
                  <div className="adp-box" id="reqlink-agent_suggest" />
                </div>
                <button type="submit" className="btn-secondary nowrap">
                  🔗 Lier
                </button>
              </form>
            ) : null}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <span className="card-title">🖊️ Circuit de validation</span>
        </div>
        <div className="card-corps">
          {aQualifier ? (
            <>
              <p className="muted marge-bas">
                Circuit pré-rempli depuis le service (« {req.serviceName || "—"} ») et les
                paramètres. Ajustez librement (libellé, valideur, e-mail, ordre), puis lancez :
                chaque valideur recevra un lien personnel, l'un après l'autre.{" "}
                <a href="/referentiels/services" className="txt-primary">
                  Compléter les valideurs des services →
                </a>
              </p>
              {circuits.length ? (
                <div className="choix-circuit">
                  <span className="muted petit nowrap">📚 Circuit enregistré :</span>
                  <select id="circuit-preset">
                    <option value="">— Circuit par défaut (service + paramètres) —</option>
                    {circuits.map((c) => {
                      const n = (etapesCircuits[c.id] ?? []).length;
                      return (
                        <option key={c.id} value={c.id}>
                          {c.name} ({n} étape{n > 1 ? "s" : ""})
                        </option>
                      );
                    })}
                  </select>
                  <span className="muted petit">
                    Remplace les étapes ci-dessous (modifiables ensuite).{" "}
                    <a href="/referentiels/parametres?sub=requests" className="txt-primary">
                      Gérer les circuits →
                    </a>
                  </span>
                </div>
              ) : null}
              <form
                method="POST"
                action="/demandes"
                data-confirm="Lancer le circuit de validation ? Le premier valideur recevra immédiatement le lien par e-mail."
              >
                <Champs id={id} action="launch" csrf={csrf} />
                <table
                  className="data-table petit"
                  id="circuit-table"
                  data-circuits={JSON.stringify(etapesCircuits)}
                  data-defaut={JSON.stringify(brouillon)}
                  data-direction={JSON.stringify(direction)}
                >
                  <thead>
                    <tr>
                      <th className="col-poignee" />
                      <th>Visa (libellé)</th>
                      <th>Valideur</th>
                      <th>E-mail</th>
                      <th className="col-action" />
                    </tr>
                  </thead>
                  <tbody />
                </table>
                <div className="actions-circuit">
                  <button type="button" className="btn-secondary" data-action="circuit-ajouter">
                    ➕ Ajouter une étape
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    data-action="circuit-direction"
                    title="Insère un visa « Direction du service » en première position — utile quand la demande n'émane pas de la direction du service"
                  >
                    ⬆️ Direction du service en tête
                  </button>
                  <button
                    type="submit"
                    className="btn-primary"
                    title={
                      smtp
                        ? undefined
                        : "SMTP non configuré : le lien devra être transmis manuellement"
                    }
                  >
                    🚀 Lancer le circuit
                  </button>
                  {!smtp ? (
                    <span className="txt-warning petit">
                      ⚠️ SMTP non configuré —{" "}
                      <a href="/referentiels/parametres?sub=email" className="txt-primary">
                        Paramètres → Envoi d'e-mails
                      </a>
                    </span>
                  ) : null}
                </div>
              </form>
            </>
          ) : (
            <table className="data-table petit">
              <thead>
                <tr>
                  <th className="col-poignee">#</th>
                  <th>Visa</th>
                  <th>Valideur</th>
                  <th>Décision</th>
                  <th>Avis motivé</th>
                  <th>Notifié</th>
                </tr>
              </thead>
              <tbody>
                {req.steps.map((s) => {
                  const courante = req.status === "en_validation" && req.currentStep === s.ordre;
                  let decision: React.ReactNode = (
                    <span className="badge badge-muted">À venir</span>
                  );
                  if (s.decision === "approuve" || s.decision === "refuse") {
                    decision = (
                      <>
                        <span
                          className={`badge ${s.decision === "approuve" ? "badge-success" : "badge-danger"}`}
                        >
                          {s.decision === "approuve" ? "✅ Favorable" : "⛔ Défavorable"}
                        </span>
                        <br />
                        <span className="muted tres-petit">
                          {s.decidedAt ? dateHeure(s.decidedAt) : ""}
                        </span>
                      </>
                    );
                  } else if (courante) {
                    decision = <span className="badge badge-info">⏳ En attente</span>;
                  } else if (req.status === "refusee" || req.status === "annulee") {
                    decision = <span className="badge badge-muted">Sans objet</span>;
                  }
                  const lien = liens.get(s.id);
                  return (
                    <tr key={s.id} className={courante ? "ligne-courante" : ""}>
                      <td className="muted">{s.ordre}</td>
                      <td>
                        <strong>{s.label}</strong>
                      </td>
                      <td>
                        {s.validatorName || "—"}
                        <br />
                        <span className="muted petit">{s.validatorEmail}</span>
                      </td>
                      <td>{decision}</td>
                      <td className="col-avis">
                        {s.avis ? `« ${s.avis} »` : <span className="muted">—</span>}
                      </td>
                      <td className="muted petit">
                        {s.notifiedAt ? `📧 ${jourMois(s.notifiedAt)}` : "—"}
                        {courante && !s.notifiedAt ? (
                          <>
                            <br />
                            <span
                              className="txt-warning"
                              title="L'e-mail n'a pas pu être envoyé (voir l'historique de la demande). Transmettez le lien de visa manuellement."
                            >
                              ⚠️ e-mail non parti
                            </span>
                          </>
                        ) : null}
                        {s.remindedAt ? (
                          <>
                            <br />🔔 {jourMois(s.remindedAt)}
                          </>
                        ) : null}
                        {lien ? (
                          <>
                            <br />
                            <button
                              type="button"
                              className="btn-icon lien-visa"
                              title="Copier le lien de visa"
                              data-action="copier-lien"
                              data-url={lien}
                            >
                              🔗 lien
                            </button>
                          </>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <span className="card-title">⚡ Actions</span>
        </div>
        <div className="card-corps actions-demande">
          {req.status === "en_validation" ? (
            <form method="POST" action="/demandes">
              <Champs id={id} action="resend" csrf={csrf} />
              <button type="submit" className="btn-secondary">
                📧 Relancer le valideur en cours
              </button>
            </form>
          ) : null}
          {req.status === "validee" ? (
            <>
              {agent ? (
                <>
                  <a
                    href={`/utilisateurs/${agent.id}`}
                    className="btn-primary sans-soulignement"
                    data-action="voir-agent"
                    data-id={agent.id}
                    data-nom={nomDe(agent)}
                  >
                    👤 Attribuer matériel / ligne (fiche agent)
                  </a>
                  <form method="POST" action="/demandes" target="_blank" rel="noopener">
                    <Champs id={id} action="generate_bon" csrf={csrf} />
                    <button type="submit" className="btn-secondary">
                      📄 Générer le bon de remise lié
                    </button>
                  </form>
                </>
              ) : (
                <span className="txt-warning petit centre-v">
                  ⚠️ Liez d'abord la demande à un agent du référentiel pour attribuer et générer le
                  bon.
                </span>
              )}
              <form
                method="POST"
                action="/demandes"
                data-confirm="Marquer la demande comme livrée ? (Utile si la remise s'est faite sans bon électronique.)"
              >
                <Champs id={id} action="deliver" csrf={csrf} />
                <button type="submit" className="btn-secondary">
                  📦 Marquer livrée
                </button>
              </form>
            </>
          ) : null}
          {req.bon ? (
            <a
              href={`/bon?bon_id=${req.bon.id}`}
              target="_blank"
              rel="noopener"
              className="btn-secondary sans-soulignement"
            >
              🖨️ Bon {req.bon.numero} —{" "}
              {req.bon.status === "signed"
                ? "✅ signé"
                : req.bon.status === "pending"
                  ? "⏳ en attente de signature"
                  : "🚫 annulé"}
            </a>
          ) : null}
          {ouverte ? (
            <details className="zone-refus">
              <summary>⛔ Refuser ou annuler la demande</summary>
              <div className="zone-refus-corps">
                <form
                  method="POST"
                  action="/demandes"
                  className="form-refus"
                  data-confirm="Refuser définitivement cette demande ? Le demandeur verra le motif via son lien de suivi."
                >
                  <Champs id={id} action="refuse" csrf={csrf} />
                  <input
                    type="text"
                    name="reason"
                    required
                    placeholder="Motif du refus (visible par le demandeur)"
                  />
                  <button type="submit" className="btn-secondary txt-danger">
                    ⛔ Refuser
                  </button>
                </form>
                <form
                  method="POST"
                  action="/demandes"
                  data-confirm="Annuler cette demande (sans notification au demandeur) ?"
                >
                  <Champs id={id} action="cancel" csrf={csrf} />
                  <button type="submit" className="btn-secondary">
                    🚫 Annuler sans notifier
                  </button>
                </form>
              </div>
            </details>
          ) : null}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <span className="card-title">🕐 Historique</span>
        </div>
        <div className="card-corps">
          {!historique.length ? <div className="muted">Aucun événement.</div> : null}
          {historique.map((e) => (
            <div className="ligne-historique" key={e.id}>
              <span className="muted nowrap">{dateHeure(e.actionDate)}</span>
              <span className="flex-1">{e.actionDesc}</span>
              <span className="muted">{e.author}</span>
            </div>
          ))}
        </div>
      </div>
      <ScriptsApres srcs={["/js/parc.js", "/js/bon.js", "/js/demandes.js"]} />
    </>
  );
}
