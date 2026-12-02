import { ScriptsApres } from "@/components/scripts-apres";
import { Csrf } from "@/components/ui";
import {
  equipementHtml,
  etapeActive,
  statutDemande,
  trouverAgent,
  typeDemande,
} from "@/modules/demandes/server";
import { dateA, dateCourte, PagePublique } from "@/modules/demandes/vues";
import { prisma } from "@/server/db";
import { contexteAnonyme } from "@/server/page";

export const metadata = { title: "Visa d'une demande – SimCity", robots: { index: false } };

function Dotation({ titre, html }: { titre: string; html: string }) {
  return (
    <div className="info">
      <div className="surtitre">{titre}</div>
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: HTML produit par equipementHtml, valeurs échappées. */}
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

/** GET /valider/<jeton> : visa d'un valideur par lien personnel (port de ?page=valider). */
export default async function Valider({ params }: { params: Promise<{ token: string }> }) {
  const jeton = (await params).token.replace(/[^a-zA-Z0-9]/g, "");
  const { csrf, flashes } = await contexteAnonyme();
  const etape = jeton ? await prisma.requestStep.findUnique({ where: { token: jeton } }) : null;
  const req = etape
    ? await prisma.request.findUnique({
        where: { id: etape.requestId },
        include: { steps: { orderBy: { ordre: "asc" } } },
      })
    : null;

  if (!etape || !req) {
    return (
      <PagePublique>
        <div className="card">
          <div className="error">
            <span>⛔</span>
            <span>Ce lien de validation est invalide.</span>
          </div>
        </div>
      </PagePublique>
    );
  }

  const active = etapeActive(etape, req);
  const remplace = req.replaceAgent
    ? await trouverAgent(req.replacedAgentEmail, req.replacedAgentName ?? "")
    : null;
  const [dotation, dotationRemplace] = await Promise.all([
    req.agentId ? equipementHtml(req.agentId) : Promise.resolve(""),
    remplace ? equipementHtml(remplace.id) : Promise.resolve(""),
  ]);
  // « Mes autres demandes à viser » : toutes les étapes liées à cette adresse.
  const autres = etape.validatorEmail
    ? await prisma.requestStep.findMany({
        where: {
          validatorEmail: etape.validatorEmail,
          id: { not: etape.id },
        },
        include: { request: true },
        orderBy: { request: { createdAt: "desc" } },
        take: 30,
      })
    : [];
  const aViser = (s: (typeof autres)[number]) =>
    s.decision === null &&
    s.request.status === "en_validation" &&
    s.request.currentStep === s.ordre;
  autres.sort((a, b) => Number(aViser(b)) - Number(aViser(a)));
  // Visas déjà rendus avant cette étape, avec leur avis motivé.
  const precedents = req.steps.filter((s) => s.ordre < etape.ordre && s.decision !== null);
  const enCours = req.steps.find((s) => s.ordre === req.currentStep);
  const erreur = flashes.find(([c]) => c === "danger")?.[1];

  return (
    <PagePublique>
      <div className="card">
        <div className="card-head">
          <span className="ico">🖊️</span>
          <h2>Visa « {etape.label} »</h2>
        </div>
        <div className="sub">
          Demande de téléphone <strong>{req.numero}</strong> — {statutDemande(req.status)[0]}
        </div>

        {etape.decision !== null ? (
          <div className={`info ${etape.decision === "approuve" ? "ok" : "ko"}`}>
            {etape.decision === "approuve" ? "✅ " : "⛔ "}
            <strong>
              {etape.decision === "approuve"
                ? "Visa favorable enregistré"
                : "Visa défavorable enregistré"}
            </strong>
            {etape.validatorName ? ` par ${etape.validatorName}` : ""}
            {etape.decidedAt ? ` le ${dateA(etape.decidedAt)}` : ""}.
            {etape.avis ? <div className="avis">Avis : « {etape.avis} »</div> : null}
          </div>
        ) : req.status === "refusee" || req.status === "annulee" ? (
          <div className="error neutre">
            Cette demande est close (
            {req.status === "refusee" ? "refusée à une étape précédente" : "annulée par la DSI"}) —
            aucun visa n'est attendu de votre part.
          </div>
        ) : !active && req.status === "en_validation" && req.currentStep < etape.ordre ? (
          <div className="info attente">
            ⏳ Ce n'est pas encore votre tour : la demande est au visa « {enCours?.label ?? ""} ».
            Vous serez notifié(e) par e-mail quand elle arrivera à votre étape.
          </div>
        ) : !active && req.status === "a_qualifier" ? (
          <div className="info attente">
            🕐 La demande est encore en cours de qualification par la DSI.
          </div>
        ) : !active ? (
          <div className="error neutre">Ce lien de validation a expiré.</div>
        ) : null}

        <div className="info">
          <dl className="dl">
            <dt>Type</dt>
            <dd>{typeDemande(req.type)}</dd>
            <dt>Agent</dt>
            <dd>
              <strong>{req.agentName}</strong>
              {req.agentFonction ? ` — ${req.agentFonction}` : ""}
            </dd>
            <dt>Service</dt>
            <dd>{req.serviceName || "—"}</dd>
            <dt>Remplacement d'agent</dt>
            <dd>
              {req.replaceAgent
                ? `Oui${req.replacedAgentName ? ` — ${req.replacedAgentName}` : ""}`
                : "Non"}
            </dd>
            <dt>Remplacement de téléphone</dt>
            <dd>
              {req.replaceDevice ? `Oui — motif : ${req.replaceMotif || "non précisé"}` : "Non"}
            </dd>
            <dt>Déposée le</dt>
            <dd>{dateA(req.createdAt)}</dd>
          </dl>
          <div className="motivation">
            <div className="surtitre">Motivation du besoin</div>
            <div>{req.motivation}</div>
          </div>
        </div>

        {precedents.length ? (
          <div className="info blanc">
            <div className="surtitre">💬 Avis des visas précédents</div>
            {precedents.map((s) => (
              <div className="visa-precedent" key={s.id}>
                <div>
                  {s.decision === "approuve" ? "✅" : "⛔"} <strong>{s.label}</strong>
                  {s.validatorName ? ` — ${s.validatorName}` : ""}{" "}
                  <span className="meta">
                    {s.decision === "approuve" ? "favorable" : "défavorable"}
                    {s.decidedAt ? `, le ${dateA(s.decidedAt)}` : ""}
                  </span>
                </div>
                {s.avis ? (
                  <div className="avis-precedent">« {s.avis} »</div>
                ) : (
                  <div className="meta">Aucun avis rédigé.</div>
                )}
              </div>
            ))}
          </div>
        ) : null}

        {req.agentId ? (
          <Dotation titre="📦 Équipement actuel de l'agent (parc DSI)" html={dotation} />
        ) : (
          <div className="info">
            <div className="surtitre">📦 Équipement actuel de l'agent (parc DSI)</div>
            <div className="meta">
              Agent non rattaché au référentiel de la DSI : son équipement actuel n'est pas connu de
              l'outil.
            </div>
          </div>
        )}
        {remplace ? (
          <Dotation
            titre={`♻️ Équipement de l'agent remplacé (${`${remplace.firstName ?? ""} ${remplace.lastName ?? ""}`.trim()})`}
            html={dotationRemplace}
          />
        ) : null}

        <div className="info blanc">
          <div className="surtitre">Circuit de validation</div>
          {req.steps.map((s) => {
            const moi = s.id === etape.id;
            let ic = "•";
            let tag = <span className="tag tag-todo">À venir</span>;
            if (s.decision === "approuve") {
              ic = "✅";
              tag = <span className="tag tag-ok">Favorable</span>;
            } else if (s.decision === "refuse") {
              ic = "⛔";
              tag = <span className="tag tag-ko">Défavorable</span>;
            } else if (req.status === "en_validation" && req.currentStep === s.ordre) {
              ic = "⏳";
              tag = <span className="tag tag-wait">En cours</span>;
            }
            return (
              <div className={`step${moi ? " moi" : ""}`} key={s.id}>
                <span className="ic">{ic}</span>
                <div className="corps">
                  <strong>{s.label}</strong>
                  {s.validatorName ? ` — ${s.validatorName}` : ""}{" "}
                  {moi ? <span className="vous">(vous)</span> : null}
                  <br />
                  <span className="meta">{s.decidedAt ? dateA(s.decidedAt) : ""}</span>
                  {s.avis && s.decision !== null ? <div className="avis">« {s.avis} »</div> : null}
                </div>
                {tag}
              </div>
            );
          })}
        </div>

        {active ? (
          <>
            {erreur ? <div className="error">⚠️ {erreur}</div> : null}
            <form method="POST" action={`/valider/${jeton}`} id="form-visa">
              <Csrf jeton={csrf} />
              <label htmlFor="validator_name">Votre nom</label>
              <input
                type="text"
                name="validator_name"
                id="validator_name"
                required
                placeholder="Prénom Nom"
                defaultValue={etape.validatorName ?? ""}
              />
              <label htmlFor="avis">
                Avis motivé sur la demande{" "}
                <span className="normal">(obligatoire en cas de refus)</span>
              </label>
              <textarea name="avis" id="avis" rows={3} placeholder="Votre avis…" />
              <div className="btn-row">
                <button type="submit" name="decision" value="approuve" className="btn btn-approve">
                  ✅ Approuver
                </button>
                <button
                  type="submit"
                  name="decision"
                  value="refuse"
                  className="btn btn-refuse"
                  data-confirm="Confirmer le refus de cette demande ? Elle sera close et le demandeur informé."
                >
                  ⛔ Refuser
                </button>
              </div>
              <p className="mention">
                Votre décision est horodatée et tracée. Ce lien vous est strictement personnel.
              </p>
            </form>
          </>
        ) : null}
      </div>

      {autres.length ? (
        <div className="card">
          <div className="card-head">
            <span className="ico">🗂️</span>
            <h2 className="petit">Mes autres demandes à viser</h2>
          </div>
          <div className="sub">
            Toutes les demandes associées à votre adresse ({etape.validatorEmail})
          </div>
          {autres.map((m) => {
            const mienne = aViser(m);
            let tag = <span className="tag tag-todo">En amont</span>;
            if (mienne) tag = <span className="tag tag-warn">⏳ À viser</span>;
            else if (m.decision === "approuve")
              tag = <span className="tag tag-ok">Visé favorable</span>;
            else if (m.decision === "refuse")
              tag = <span className="tag tag-ko">Visé défavorable</span>;
            else if (m.request.status === "refusee" || m.request.status === "annulee")
              tag = <span className="tag tag-todo">Close</span>;
            return (
              <div className="step" key={m.id}>
                <span className="ic">{mienne ? "🔔" : "📄"}</span>
                <div className="corps">
                  <a href={`/valider/${m.token}`}>{m.request.numero}</a> — {m.request.agentName}{" "}
                  <span className="meta">({m.request.serviceName || "—"})</span>
                  <br />
                  <span className="meta">
                    Visa « {m.label} » · déposée le {dateCourte(m.request.createdAt)}
                  </span>
                </div>
                {tag}
              </div>
            );
          })}
        </div>
      ) : null}
      <ScriptsApres srcs={["/js/flash-clear.js", "/js/valider.js"]} />
    </PagePublique>
  );
}
