import { notFound } from "next/navigation";
import { ScriptsApres } from "@/components/scripts-apres";
import { dateHeure } from "@/lib/libelles";
import { statutDemande, typeDemande } from "@/modules/demandes/server";
import { dateA, dateCourte } from "@/modules/demandes/vues";
import { fichierLogo } from "@/modules/parametres/server";
import { prisma } from "@/server/db";
import { idDeRoute, requireUser } from "@/server/guards";

export const metadata = { title: "Demande de téléphone – SimCity" };

/**
 * Récapitulatif imprimable d'une demande (port de ?page=pdf_demande) : pièce justificative
 * reprenant le formulaire papier avec les visas électroniques. Réservé aux comptes connectés.
 */
export default async function Recapitulatif({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const req = await prisma.request.findUnique({
    where: { id: idDeRoute((await params).id) },
    include: { steps: { orderBy: { ordre: "asc" } } },
  });
  if (!req) notFound();
  const logo = Boolean(await fichierLogo());
  const coche = (v: boolean) => (v ? "☑ Oui" : "☐ Non");
  return (
    <>
      <link href="/css/recap-demande.css" rel="stylesheet" />
      <title>{`Demande ${req.numero} — ${req.agentName}`}</title>
      <div className="page-recap">
        <div className="toolbar no-print">
          <button type="button" data-action="imprimer">
            🖨️ Imprimer
          </button>
        </div>
        <div className="entete">
          <div>{logo ? <img src="/logo-bons" className="logo" alt="Logo" /> : null}</div>
          <div>
            <h1>DEMANDE DE TÉLÉPHONE PORTABLE</h1>
            <p className="numero">
              N° {req.numero} — {statutDemande(req.status)[0]}
            </p>
            <p className="depot">Déposée le {dateA(req.createdAt)}</p>
          </div>
          <div />
        </div>
        <div className="section">
          <h3>👤 Demande</h3>
          <table>
            <tbody>
              <tr>
                <th className="l220">Type de demande</th>
                <td>{typeDemande(req.type)}</td>
              </tr>
              <tr>
                <th>Service</th>
                <td>{req.serviceName || "—"}</td>
              </tr>
              <tr>
                <th>Nom de l'agent</th>
                <td>
                  <strong>{req.agentName}</strong>
                </td>
              </tr>
              <tr>
                <th>Fonction</th>
                <td>{req.agentFonction || "—"}</td>
              </tr>
              <tr>
                <th>Remplacement d'un(e) agent sur ce poste</th>
                <td>
                  {coche(req.replaceAgent)}
                  {req.replaceAgent && req.replacedAgentName ? ` — ${req.replacedAgentName}` : ""}
                </td>
              </tr>
              <tr>
                <th>Remplacement d'un téléphone existant</th>
                <td>
                  {coche(req.replaceDevice)}
                  {req.replaceDevice ? ` — motif : ${req.replaceMotif || "non précisé"}` : ""}
                </td>
              </tr>
              <tr>
                <th>Motivation du besoin</th>
                <td className="pre">{req.motivation}</td>
              </tr>
              <tr>
                <th>E-mail du bénéficiaire</th>
                <td>{req.agentEmail || "—"}</td>
              </tr>
              <tr>
                <th>Demandeur</th>
                <td>
                  {req.requesterName || "—"}
                  {req.requesterEmail ? ` — ${req.requesterEmail}` : ""}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="section">
          <h3>🖊️ Circuit de validation</h3>
          <table>
            <thead>
              <tr>
                <th className="l170">Visa</th>
                <th className="l170">Valideur</th>
                <th className="l110">Date</th>
                <th className="l90">Décision</th>
                <th>Avis motivé</th>
              </tr>
            </thead>
            <tbody>
              {!req.steps.length ? (
                <tr>
                  <td colSpan={5} className="vide">
                    Circuit non lancé
                  </td>
                </tr>
              ) : null}
              {req.steps.map((s) => (
                <tr key={s.id}>
                  <td>{s.label}</td>
                  <td>{s.validatorName || "—"}</td>
                  <td>{s.decidedAt ? dateHeure(s.decidedAt) : "—"}</td>
                  <td>
                    {s.decision === "approuve"
                      ? "✅ Favorable"
                      : s.decision === "refuse"
                        ? "⛔ Défavorable"
                        : "—"}
                  </td>
                  <td>{s.avis ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {req.status === "refusee" && req.refusalReason ? (
            <p className="refus">
              <strong>{req.refusalReason}</strong>
            </p>
          ) : null}
          {req.status === "livree" ? (
            <p className="livre">
              <strong>
                📦 Matériel remis{req.deliveredAt ? ` le ${dateCourte(req.deliveredAt)}` : ""}
                {req.bonId ? " — voir bon de remise associé" : ""}.
              </strong>
            </p>
          ) : null}
        </div>
        <div className="nota">
          <strong>Nota :</strong> Nous vous rappelons que l'attribution d'un téléphone portable
          relève des avantages en nature susceptibles de demande de justificatif par la Chambre
          Régionale des Comptes. Il vous appartient de bien évaluer le besoin et d'en contrôler
          l'usage. Les visas ci-dessus ont été recueillis électroniquement (liens personnels
          horodatés, adresse IP conservée).
        </div>
      </div>
      <ScriptsApres srcs={["/js/bon.js"]} />
    </>
  );
}
