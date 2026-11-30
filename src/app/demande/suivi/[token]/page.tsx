import { statutDemande, typeDemande } from "@/modules/demandes/server";
import { dateA, dateCourte, PagePublique } from "@/modules/demandes/vues";
import { prisma } from "@/server/db";

export const metadata = { title: "Suivi de demande – SimCity", robots: { index: false } };

/** GET /demande/suivi/<jeton> : avancement d'une demande pour le demandeur (sans session). */
export default async function Suivi({ params }: { params: Promise<{ token: string }> }) {
  const jeton = (await params).token.replace(/[^a-zA-Z0-9]/g, "");
  const req = jeton
    ? await prisma.request.findUnique({
        where: { trackToken: jeton },
        include: { steps: { orderBy: { ordre: "asc" } } },
      })
    : null;
  return (
    <PagePublique>
      <div className="card">
        {!req ? (
          <div className="error">
            <span>⛔</span>
            <span>Ce lien de suivi est invalide.</span>
          </div>
        ) : (
          <>
            <div className="card-head">
              <span className="ico">📍</span>
              <h2>Suivi — {req.numero}</h2>
            </div>
            <div className="sub">
              {typeDemande(req.type)} pour <strong>{req.agentName}</strong>
              {req.serviceName ? ` — ${req.serviceName}` : ""}
            </div>
            <div className="info">
              Statut actuel : <strong>{statutDemande(req.status)[0]}</strong>
              <br />
              <span className="date">Déposée le {dateA(req.createdAt)}</span>
              {req.status === "refusee" && req.refusalReason ? (
                <div className="rouge">{req.refusalReason}</div>
              ) : null}
              {req.status === "livree" ? (
                <div className="vert">
                  Le matériel a été remis
                  {req.deliveredAt ? ` le ${dateCourte(req.deliveredAt)}` : ""}.
                </div>
              ) : null}
            </div>
            {req.status === "a_qualifier" ? (
              <div className="step">
                <span className="ic">🕐</span>
                <div>
                  La demande est en cours d'examen par la DSI avant le lancement du circuit de
                  validation.
                </div>
              </div>
            ) : null}
            {req.steps.map((s) => {
              let ic = "•";
              let txt = "À venir";
              if (s.decision === "approuve") {
                ic = "✅";
                txt = `Visa favorable le ${s.decidedAt ? dateCourte(s.decidedAt) : ""}`;
              } else if (s.decision === "refuse") {
                ic = "⛔";
                txt = `Visa défavorable le ${s.decidedAt ? dateCourte(s.decidedAt) : ""}`;
              } else if (req.status === "en_validation" && req.currentStep === s.ordre) {
                ic = "⏳";
                txt = "En attente de visa";
              } else if (req.status === "refusee" || req.status === "annulee") {
                ic = "➖";
                txt = "Sans objet";
              }
              return (
                <div className="step" key={s.id}>
                  <span className="ic">{ic}</span>
                  <div>
                    <strong>{s.label}</strong>
                    {s.validatorName ? ` — ${s.validatorName}` : ""}
                    <br />
                    <span className="meta">{txt}</span>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>
    </PagePublique>
  );
}
