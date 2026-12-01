import { ScriptsApres } from "@/components/scripts-apres";
import { formatPhone } from "@/lib/format";
import { dateHeure } from "@/lib/libelles";
import { contenu, etat } from "@/modules/bons/server";
import { prisma } from "@/server/db";
import { contexteAnonyme } from "@/server/page";

export const metadata = { title: "Signature – SimCity", robots: { index: false } };

/**
 * GET /signer/<jeton> : page publique de signature d'un bon (port de ?page=sign).
 * Aucune session : le jeton (64 caractères aléatoires, 30 jours) fait foi.
 */
export default async function Signer({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ signe?: string }>;
}) {
  const jeton = (await params).token.replace(/[^a-zA-Z0-9]/g, "");
  const { csrf } = await contexteAnonyme();
  const bon = jeton
    ? await prisma.bon.findUnique({
        where: { token: jeton },
        include: { agent: { include: { service: true } } },
      })
    : null;
  const e = bon ? etat(bon) : null;
  const scripts = <ScriptsApres srcs={["/js/signature.js"]} />;

  // Signature qui vient d'aboutir.
  if (bon && e === "signed" && (await searchParams).signe === "1") {
    return (
      <>
        <link href="/css/signature.css" rel="stylesheet" />
        <div className="page-signature ok" data-signe="1">
          <div className="boite">
            <div className="coche">✅</div>
            <h2>Signature enregistrée</h2>
            <p>
              Merci <strong>{bon.signerName}</strong>.<br />
              Votre signature a bien été prise en compte.
            </p>
            <p className="heure">
              Signé le {bon.signedAt ? dateHeure(bon.signedAt).replace(" ", " à ") : ""}
            </p>
            <p className="fermer">👍 Vous pouvez fermer cet onglet.</p>
          </div>
        </div>
        {scripts}
      </>
    );
  }

  // Restitution : bloquée tant que la remise n'est pas signée.
  let remiseNonSignee = false;
  let incident = "";
  if (bon && e === "pending" && bon.type === "restitution") {
    if (bon.parentId) {
      const p = await prisma.bon.findUnique({
        where: { id: bon.parentId },
        select: { status: true },
      });
      remiseNonSignee = p?.status !== "signed";
    } else {
      remiseNonSignee =
        (await prisma.bon.count({
          where: { agentId: bon.agentId, type: "remise", status: "signed" },
        })) === 0;
    }
    if (!remiseNonSignee) {
      // Motif d'archivage récent (perte, casse…) rappelé sur la restitution.
      const mots = ["archivé", "Perdu", "Volé", "Cassé"];
      const alerte = await prisma.historyLog.findFirst({
        where: {
          agentId: bon.agentId,
          OR: mots.map((m) => ({ actionDesc: { contains: m, mode: "insensitive" as const } })),
        },
        orderBy: { actionDate: "desc" },
      });
      incident = alerte?.actionDesc ?? "";
    }
  }
  const items = bon ? contenu(bon) : null;
  const nomAgent = bon ? `${bon.agent.firstName ?? ""} ${bon.agent.lastName ?? ""}`.trim() : "";

  return (
    <>
      <link href="/css/signature.css" rel="stylesheet" />
      <div className="page-signature">
        <div className="carte">
          {!bon ? (
            <div className="erreur">⛔ Ce lien de signature est invalide.</div>
          ) : e === "signed" ? (
            <div className="reussite">
              <div className="icone">✅</div>
              <h2>Déjà signé</h2>
              <p>
                Le bon <strong>{bon.numero}</strong> a déjà été signé
                {bon.signerName ? (
                  <>
                    {" "}
                    par <strong>{bon.signerName}</strong> le{" "}
                    {bon.signedAt ? dateHeure(bon.signedAt).replace(" ", " à ") : ""}
                  </>
                ) : null}
                .
              </p>
            </div>
          ) : e === "cancelled" ? (
            <div className="erreur neutre">
              <div className="icone">🚫</div>
              <strong>Bon annulé</strong>
              <br />
              <br />
              Ce bon n'est plus valide{bon.cancelReason ? ` : ${bon.cancelReason}` : ""}.
              <br />
              <br />
              <span className="petit">Demandez à votre DSI de générer un nouveau bon.</span>
            </div>
          ) : e === "expired" ? (
            <div className="erreur orange">
              <div className="icone">⏰</div>
              <strong>Lien expiré</strong>
              <br />
              <br />
              Ce lien de signature a expiré.
              <br />
              <br />
              <span className="petit">Demandez à votre DSI de générer un nouveau bon.</span>
            </div>
          ) : remiseNonSignee ? (
            <div className="erreur orange">
              <div className="icone">🔒</div>
              <strong>Signature impossible</strong>
              <br />
              <br />
              Le <strong>bon de restitution</strong> ne peut pas être signé avant le{" "}
              <strong>bon de remise</strong>.
              <br />
              <br />
              <span className="petit">
                Demandez à votre DSI de générer et vous transmettre d'abord le bon de remise.
              </span>
            </div>
          ) : (
            <>
              <h2>✍️ Signature électronique</h2>
              <div className="sous-titre">
                Bon de {bon.type === "remise" ? "remise de matériel" : "restitution de matériel"} —{" "}
                <strong>{bon.numero}</strong>
              </div>
              {incident ? (
                <div className="incident">
                  <div className="icone">⚠️</div>
                  <strong>Restitution suite à un incident</strong>
                  <br />
                  <span>{incident}</span>
                </div>
              ) : null}
              <div className="info">
                <strong>{nomAgent}</strong>
                {bon.agent.service?.name ?? ""}
                {items && (items.devices.length || items.lines.length) ? (
                  <div className="equipements">
                    <div className="equipements-titre">
                      {bon.type === "remise" ? "Équipements remis" : "Équipements à restituer"}
                    </div>
                    {items.devices.map((it) => (
                      <div key={`d${it.device_id}`}>
                        📱 {`${it.brand} ${it.name}`.trim()}{" "}
                        <span className="gris">— IMEI {it.imei}</span>
                      </div>
                    ))}
                    {items.lines.map((it) => (
                      <div key={`l${it.line_id}`}>
                        📞 {formatPhone(it.phone_number)}
                        {it.esim ? (
                          <>
                            {" "}
                            <span className="tag-esim">eSIM</span>
                          </>
                        ) : null}
                        {it.personal_device ? (
                          <span className="gris"> (appareil personnel)</span>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
              <form method="POST" action={`/signer/${jeton}`} id="sigForm">
                <input type="hidden" name="csrf_token" value={csrf} />
                <label htmlFor="signer_name">Votre nom complet</label>
                <input
                  type="text"
                  id="signer_name"
                  name="signer_name"
                  required
                  placeholder="Prénom Nom"
                  defaultValue={nomAgent}
                />
                <label htmlFor="sigCanvas">
                  Votre signature <span>(signez dans le cadre ci-dessous)</span>
                </label>
                <div className="cadre">
                  <canvas id="sigCanvas" height={200} suppressHydrationWarning />
                </div>
                <div className="aide">Signez avec votre doigt ou la souris</div>
                <button type="button" className="effacer" id="btnClear">
                  🗑️ Effacer
                </button>
                <br />
                <input type="hidden" name="signature_data" id="sig_data" />
                <button type="submit" className="signer" id="btnSign" disabled>
                  Valider ma signature
                </button>
              </form>
            </>
          )}
        </div>
      </div>
      {scripts}
    </>
  );
}
