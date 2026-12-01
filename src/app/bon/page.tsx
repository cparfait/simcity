import QRCode from "qrcode";
import { ScriptsApres } from "@/components/scripts-apres";
import { formatPhone } from "@/lib/format";
import { couleurValide } from "@/lib/theming";
import { type ContenuBon, contenu, instantane, libelleEtat, signable } from "@/modules/bons/server";
import { fichierLogo } from "@/modules/parametres/server";
import { getSetting } from "@/server/config-store";
import { prisma } from "@/server/db";
import { readFlashes } from "@/server/flash";
import { requireUser } from "@/server/guards";
import { csrfToken } from "@/server/http";
import { smtpConfigure } from "@/server/mailer";
import { lienSignature } from "@/server/url";

export const metadata = { title: "Bon de remise – SimCity" };

type Bon = NonNullable<Awaited<ReturnType<typeof prisma.bon.findUnique>>>;
type Agent = NonNullable<Awaited<ReturnType<typeof chargerAgent>>>;

function chargerAgent(id: number) {
  return prisma.agent.findUnique({ where: { id }, include: { service: true } });
}

function date(d: Date): string {
  return d.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
}

function TableEquipements({ items }: { items: ContenuBon | null }) {
  const materiels = items?.devices ?? [];
  const lignes = items?.lines ?? [];
  return (
    <table>
      <thead>
        <tr>
          <th>Type</th>
          <th>Détails</th>
          <th>Identifiant</th>
        </tr>
      </thead>
      <tbody>
        {materiels.map((d) => (
          <tr key={`d${d.device_id}`}>
            <td>Matériel</td>
            <td>{`${d.brand} ${d.name}`}</td>
            <td>
              {d.inventory_label
                ? `Inv: ${d.inventory_label} | S/N: ${d.serial_number || d.imei}`
                : `IMEI: ${d.imei}${d.serial_number ? ` | S/N: ${d.serial_number}` : ""}`}
            </td>
          </tr>
        ))}
        {lignes.map((l) =>
          l.personal_device ? (
            <tr key={`l${l.line_id}`}>
              <td>
                Tél. perso
                <br />
                <small>(BYOD)</small>
              </td>
              <td>{l.plan_name || "Forfait inconnu"}</td>
              <td>
                📲 Appareil personnel
                <br />
                <small>N° : {formatPhone(l.phone_number)}</small>
              </td>
            </tr>
          ) : (
            <tr key={`l${l.line_id}`}>
              <td>
                Abonnement
                <br />
                <small className={l.esim ? "tag-esim" : "tag-sim"}>{l.esim ? "eSIM" : "SIM"}</small>
              </td>
              <td>{l.plan_name || "Forfait inconnu"}</td>
              <td>
                N° : {formatPhone(l.phone_number)}
                {l.iccid ? (
                  <>
                    <br />
                    <small>ICCID : {l.iccid}</small>
                  </>
                ) : null}
                {l.esim && l.eid ? (
                  <>
                    <br />
                    <small>EID : {l.eid}</small>
                  </>
                ) : null}
              </td>
            </tr>
          ),
        )}
        {items === null ? (
          <tr>
            <td colSpan={3} className="vide">
              Contenu non enregistré
            </td>
          </tr>
        ) : !materiels.length && !lignes.length ? (
          <tr>
            <td colSpan={3} className="vide">
              Aucun équipement
            </td>
          </tr>
        ) : null}
      </tbody>
    </table>
  );
}

async function SectionBon({
  bon,
  agt,
  couleur,
  logo,
}: {
  bon: Bon;
  agt: Agent | null;
  couleur: string;
  logo: boolean;
}) {
  const items = contenu(bon);
  const enAttente = signable(bon);
  const url = enAttente ? await lienSignature(bon.token ?? "") : "";
  const qr = enAttente
    ? await QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 0, width: 90 })
    : "";
  const nomAgent = agt ? `${agt.firstName ?? ""} ${agt.lastName ?? ""}`.trim() : "Agent inconnu";
  const nom = items?.agent.name || nomAgent;
  const service = items?.agent.service || agt?.service?.name || "";
  const email = items?.agent.email || agt?.email || "";
  return (
    <>
      <div className="entete">
        <div>{logo ? <img src="/logo-bons" className="logo-bon" alt="Logo" /> : null}</div>
        <div className="entete-texte">
          <h1>
            {bon.type === "remise" ? "BON DE REMISE DE MATÉRIEL" : "BON DE RESTITUTION DE MATÉRIEL"}
          </h1>
          <p className="numero">N° {bon.numero || "—"}</p>
          <p className="genere">Généré le {date(bon.createdAt)}</p>
        </div>
        <div className="qr">
          {enAttente ? (
            <>
              {/* biome-ignore lint/security/noDangerouslySetInnerHtml: SVG produit par la bibliothèque qrcode à partir d'une URL de l'application. */}
              <div className="qr-svg" dangerouslySetInnerHTML={{ __html: qr }} />
              <a href={url} style={{ color: couleur }}>
                Signer en ligne
              </a>
            </>
          ) : (
            <div className="etat">{libelleEtat(bon)}</div>
          )}
        </div>
      </div>
      {bon.status === "cancelled" ? (
        <div className="annule">
          🚫 BON ANNULÉ{bon.cancelReason ? ` — ${bon.cancelReason}` : ""}
        </div>
      ) : null}
      <div className="section">
        <h3>👤 Bénéficiaire</h3>
        <p>
          <strong>{nom}</strong>
          <br />
          Service : {service || "Non assigné"} | Email : {email || "Non renseigné"}
        </p>
      </div>
      <div className="section">
        <h3>
          📱{" "}
          {bon.type === "remise"
            ? "Équipements confiés"
            : bon.status === "signed"
              ? "Équipements restitués"
              : "Équipements à restituer"}
        </h3>
        <TableEquipements items={items} />
      </div>
      <p className="mention">
        {bon.type === "remise"
          ? "Je soussigné(e) reconnais avoir reçu le matériel et/ou les abonnements désignés ci-dessus et m'engage à en faire un usage professionnel et à les restituer sur demande."
          : "Je soussigné(e) certifie avoir restitué le matériel et/ou les abonnements désignés ci-dessus en bon état de fonctionnement."}
      </p>
      <div className="signatures">
        <div className="signature">
          Signature de l'Agent :
          {bon.status === "signed" && bon.signatureData ? (
            <>
              <img className="signature-image" src={bon.signatureData} alt="signature" />
              <div className="signature-nom">
                {bon.signerName} —{" "}
                {bon.signedAt?.toLocaleString("fr-FR", {
                  timeZone: "Europe/Paris",
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </div>
            </>
          ) : (
            <>
              <br />
              <br />
              <br />
            </>
          )}
        </div>
        <div className="signature">
          Visa de la DSI :
          {bon.dsiSignatureData ? (
            <img className="signature-image" src={bon.dsiSignatureData} alt="visa DSI" />
          ) : null}
          <div className="signature-nom">{bon.dsiName || bon.createdBy || ""}</div>
        </div>
      </div>
    </>
  );
}

/** GET /bon?bon_id= | ?agent_id= : bon(s) imprimable(s) d'un cycle (port de ?page=pdf_bon). */
export default async function BonImprimable({
  searchParams,
}: {
  searchParams: Promise<{ bon_id?: string; agent_id?: string }>;
}) {
  await requireUser();
  const sp = await searchParams;
  const [csrf, flashes, smtp, couleurSite] = await Promise.all([
    csrfToken(),
    readFlashes(),
    smtpConfigure(),
    getSetting("ui_primary_color", ""),
  ]);
  const couleur = couleurValide(couleurSite) || "#4f46e5";
  const logo = Boolean(await fichierLogo());

  // Résolution des bons à afficher — lecture seule, aucun effet de bord.
  let remise: Bon | null = null;
  let restitution: Bon | null = null;
  let agentId = 0;
  const dernierEnfant = (parentId: number) =>
    prisma.bon.findFirst({
      where: { parentId, type: "restitution", status: { not: "cancelled" } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
  const bonId = Number.parseInt(sp.bon_id ?? "", 10);
  if (bonId > 0) {
    const b = await prisma.bon.findUnique({ where: { id: bonId } });
    if (b) {
      agentId = b.agentId;
      if (b.type === "remise") {
        remise = b;
        restitution = await dernierEnfant(b.id);
      } else {
        restitution = b;
        remise = b.parentId ? await prisma.bon.findUnique({ where: { id: b.parentId } }) : null;
      }
    }
  } else {
    agentId = Number.parseInt(sp.agent_id ?? "", 10) || 0;
    if (agentId) {
      remise = await prisma.bon.findFirst({
        where: { agentId, type: "remise", status: { not: "cancelled" } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      if (remise) restitution = await dernierEnfant(remise.id);
    }
  }
  const agt = agentId ? await chargerAgent(agentId) : null;
  const nomAgent = agt ? `${agt.firstName ?? ""} ${agt.lastName ?? ""}`.trim() : "Agent inconnu";

  const pied = (
    <>
      <link href="/css/bon.css" rel="stylesheet" />
      <ScriptsApres srcs={["/js/bon.js"]} />
      {flashes.length ? <ScriptsApres srcs={["/js/flash-clear.js"]} /> : null}
    </>
  );

  // Aucun bon : écran d'information et génération.
  if (!remise && !restitution) {
    const dotation = agt ? await prisma.$transaction((tx) => instantane(tx, agentId)) : null;
    const aDotation = dotation && (dotation.devices.length || dotation.lines.length);
    return (
      <div className="page-bon page-bon-vide">
        <div className="carte-vide">
          <h2>📄 Bon de remise — {nomAgent}</h2>
          {!agt ? (
            <p>⛔ Agent introuvable.</p>
          ) : !aDotation ? (
            <p>
              ℹ️ Aucun bon n'existe pour cet agent et aucun équipement ne lui est attribué.
              <br />
              Attribuez d'abord une ligne ou un matériel, puis générez le bon de remise.
            </p>
          ) : (
            <>
              <p>
                Aucun bon n'a encore été généré pour cet agent.
                <br />
                Sa dotation actuelle : <strong>{dotation.devices.length} matériel(s)</strong> et{" "}
                <strong>{dotation.lines.length} ligne(s)</strong>.
              </p>
              <form method="POST" action="/bons">
                <input type="hidden" name="csrf_token" value={csrf} />
                <input type="hidden" name="_action" value="generate_remise" />
                <input type="hidden" name="agent_id" value={agentId} />
                <button type="submit" className="bouton" style={{ background: couleur }}>
                  📄 Générer le bon de remise
                </button>
              </form>
            </>
          )}
          {flashes.map(([c, m], i) => (
            <p key={i} className={`flash-bon ${c === "danger" ? "erreur" : ""}`}>
              {m}
            </p>
          ))}
        </div>
        {pied}
      </div>
    );
  }

  const signables = [remise, restitution].filter((b): b is Bon => Boolean(b && signable(b)));
  const liens = await Promise.all(signables.map((b) => lienSignature(b.token ?? "")));
  // Raccourci restitution : remise signée, pas de restitution en cours, dotation en place.
  const restitutionPossible =
    remise?.status === "signed" && !restitution && agt !== null && !agt.archived;
  const dotationActuelle = restitutionPossible
    ? await prisma.$transaction((tx) => instantane(tx, agentId))
    : null;
  const peutRestituer = Boolean(
    dotationActuelle && (dotationActuelle.devices.length || dotationActuelle.lines.length),
  );

  return (
    <div className="page-bon">
      {flashes.map(([c, m], i) => (
        <div key={i} className={`no-print flash-bon ${c === "danger" ? "erreur" : ""}`}>
          {c === "danger" ? "⚠️ " : "✅ "}
          {m}
        </div>
      ))}
      <div className="barre no-print">
        <div className="barre-etat">
          <strong>👤 {nomAgent}</strong>
          {remise ? (
            <>
              {" "}
              · 📥 {remise.numero} : {libelleEtat(remise)}
            </>
          ) : null}
          {restitution ? (
            <>
              {" "}
              · 📤 {restitution.numero} : {libelleEtat(restitution)}
            </>
          ) : null}
        </div>
        <div className="barre-actions">
          {signables.map((b, i) => (
            <span key={b.id} className="barre-groupe">
              <button
                type="button"
                data-action="copier-lien"
                data-url={liens[i]}
                title={`Copier le lien de signature du bon ${b.numero}`}
              >
                🔗 Copier le lien {b.numero}
              </button>
              {smtp && agt?.email ? (
                <form method="POST" action="/bons">
                  <input type="hidden" name="csrf_token" value={csrf} />
                  <input type="hidden" name="_action" value="send_mail" />
                  <input type="hidden" name="bon_id" value={b.id} />
                  <button type="submit" title={`Envoyer le lien de signature à ${agt.email}`}>
                    📧 Envoyer {b.numero}
                  </button>
                </form>
              ) : null}
            </span>
          ))}
          {agt && !agt.archived ? (
            <form
              method="POST"
              action="/bons"
              data-confirm={
                "Générer un nouveau bon de remise à partir de la dotation actuelle ?\nLe bon en attente (s'il existe et diffère) sera annulé."
              }
            >
              <input type="hidden" name="csrf_token" value={csrf} />
              <input type="hidden" name="_action" value="generate_remise" />
              <input type="hidden" name="agent_id" value={agentId} />
              <button type="submit">📄 Générer un nouveau bon</button>
            </form>
          ) : null}
          {restitutionPossible && !peutRestituer ? (
            <span
              className="rien"
              title="Les équipements de cet agent ne lui sont plus attribués (retour en stock ou réattribution manuelle) — un bon de restitution serait vide."
            >
              ℹ️ Rien à restituer — plus d'équipement en dotation
            </span>
          ) : null}
          {peutRestituer ? (
            <form
              method="POST"
              action="/bons"
              data-confirm={
                "Générer le bon de restitution pour TOUTE la dotation actuelle ?\n(Pour une restitution partielle, passez par la fiche agent.)"
              }
            >
              <input type="hidden" name="csrf_token" value={csrf} />
              <input type="hidden" name="_action" value="generate_restitution" />
              <input type="hidden" name="ret_all" value="1" />
              <input type="hidden" name="agent_id" value={agentId} />
              <button type="submit">📤 Générer le bon de restitution</button>
            </form>
          ) : null}
          <button
            type="button"
            className="principal"
            style={{ background: couleur, borderColor: couleur }}
            data-action="imprimer"
          >
            🖨️ Imprimer
          </button>
        </div>
      </div>
      {remise ? <SectionBon bon={remise} agt={agt} couleur={couleur} logo={logo} /> : null}
      {remise && restitution ? <hr className="separateur" /> : null}
      {restitution ? (
        <SectionBon bon={restitution} agt={agt} couleur={couleur} logo={logo} />
      ) : null}
      {pied}
    </div>
  );
}
